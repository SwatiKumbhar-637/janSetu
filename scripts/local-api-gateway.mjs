import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.LOCAL_API_PORT || 4000);

process.env.AI_GATEWAY_LOCAL_URL ||= "http://127.0.0.1:8000";
process.env.GIS_LOCAL_URL ||= `http://127.0.0.1:${PORT}`;
process.env.ENABLE_DEMO_OTP ||= "true";

const USE_LOCAL_STORE =
  process.env.LOCAL_MOCK_AWS === "true" ||
  (!process.env.AWS_ACCESS_KEY_ID && !process.env.AWS_PROFILE);

async function loadHandler(relPath, exportName = "handler") {
  const fullPath = path.join(ROOT, relPath);
  const mod = await import(pathToFileURL(fullPath).href);
  return mod[exportName];
}

const [
  authHandler,
  authorizerHandler,
  gisHandler,
  issueHandler,
  mediaHandler,
  analyticsHandler,
  workforceControllerMod,
  workforceDeptSvcMod,
  workforceAdminSvcMod,
  workforceOpsControllerMod,
  workforceOfficeSvcMod,
  workforceJeSvcMod,
  liveGeoFetcherMod,
] = await Promise.all([
  loadHandler("services/iam-service/dist/controller/authController.js", "handler"),
  loadHandler("services/iam-service/dist/controller/authController.js", "authorizerHandler"),
  loadHandler("services/gis-service/dist/controller/gisController.js", "handler"),
  loadHandler("services/issue-core-service/dist/controller/issueController.js", "handler"),
  loadHandler("services/media-service/api-presigner-ts/dist/controller/mediaController.js", "handler"),
  loadHandler("services/analytics-map-service/dist/controller/publicMapController.js", "handler"),
  import(pathToFileURL(path.join(ROOT, "services/workforce-service/dist/controller/deptController.js")).href),
  import(pathToFileURL(path.join(ROOT, "services/workforce-service/dist/service/impl/DeptServiceImpl.js")).href),
  import(pathToFileURL(path.join(ROOT, "services/workforce-service/dist/service/impl/AdminServiceImpl.js")).href),
  import(pathToFileURL(path.join(ROOT, "services/workforce-service/dist/controller/workforceController.js")).href),
  import(pathToFileURL(path.join(ROOT, "services/workforce-service/dist/service/impl/OfficeServiceImpl.js")).href),
  import(pathToFileURL(path.join(ROOT, "services/workforce-service/dist/service/impl/JeServiceImpl.js")).href),
  import(pathToFileURL(path.join(ROOT, "services/workforce-service/dist/service/helper/LiveGeoFetcher.js")).href),
]);

// Local in-memory store used ONLY when AWS credentials are absent
const LOCAL_STORE_PATH = path.join(__dirname, ".local-issues.json");
const LOCAL_USERS_PATH = path.join(__dirname, ".local-users.json");
const LOCAL_MEDIA_DIR = path.join(__dirname, ".local-media");
const localMedia = new Map();

function saveLocalMedia(rec) {
  try {
    fs.mkdirSync(LOCAL_MEDIA_DIR, { recursive: true });
    const safeId = path.basename(String(rec.trackingId || ""));
    if (!safeId) return;
    fs.writeFileSync(path.join(LOCAL_MEDIA_DIR, `${safeId}.bin`), rec.buffer || Buffer.alloc(0));
    if (rec.keyframeBase64) {
      fs.writeFileSync(path.join(LOCAL_MEDIA_DIR, `${safeId}.kf.jpg`), Buffer.from(rec.keyframeBase64, "base64"));
    }
    fs.writeFileSync(
      path.join(LOCAL_MEDIA_DIR, `${safeId}.json`),
      JSON.stringify({
        trackingId: rec.trackingId,
        mediaType: rec.mediaType,
        mimeType: rec.mimeType,
        status: rec.status,
      })
    );
  } catch {
    // ignore disk write error
  }
}

function getLocalMedia(trackingId) {
  if (localMedia.has(trackingId)) return localMedia.get(trackingId);
  try {
    const safeId = path.basename(String(trackingId || ""));
    const metaPath = path.join(LOCAL_MEDIA_DIR, `${safeId}.json`);
    const binPath = path.join(LOCAL_MEDIA_DIR, `${safeId}.bin`);
    if (fs.existsSync(metaPath) && fs.existsSync(binPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      const buffer = fs.readFileSync(binPath);
      const base64 = buffer.toString("base64");
      const kfPath = path.join(LOCAL_MEDIA_DIR, `${safeId}.kf.jpg`);
      const keyframeBase64 = fs.existsSync(kfPath) ? fs.readFileSync(kfPath).toString("base64") : "";
      const rec = {
        ...meta,
        buffer,
        base64,
        keyframeBase64,
        dataUrl: `data:${meta.mimeType || "image/jpeg"};base64,${base64}`,
      };
      localMedia.set(trackingId, rec);
      return rec;
    }
  } catch {
    // ignore disk read error
  }
  return null;
}
const localIssues = new Map();
const localUsers = new Map(); // email -> { officerId, name, email, password, designation, role, departmentCode, districtCode, officeId }
const localVotes = new Map(); // semanticIssueId -> Map<userId, "YES_FIXED" | "STILL_BROKEN">
let localKillSwitch = {
  paused: false,
  reason: "Normal auto-escalation active",
  updatedAt: new Date().toISOString(),
  updatedBy: "SYSTEM",
  districtHourlyPostsUsed: 0,
  districtHourlyPostsCap: 20,
};
let localSeq = 1;

function loadLocalIssues() {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, "utf8"));
    if (Array.isArray(raw.issues)) {
      for (const item of raw.issues) {
        if (item?.semanticIssueId) localIssues.set(item.semanticIssueId, item);
      }
    }
    if (typeof raw.seq === "number") localSeq = raw.seq;
  } catch {
    // ignore corrupt local cache
  }
}

function saveLocalIssues() {
  try {
    fs.writeFileSync(
      LOCAL_STORE_PATH,
      JSON.stringify({ seq: localSeq, issues: Array.from(localIssues.values()) }, null, 2)
    );
  } catch {
    // ignore write error
  }
}

function loadLocalUsers() {
  try {
    if (!fs.existsSync(LOCAL_USERS_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(LOCAL_USERS_PATH, "utf8"));
    if (Array.isArray(raw)) {
      for (const u of raw) {
        if (u?.email) localUsers.set(u.email.toLowerCase(), u);
      }
    }
  } catch {
    // ignore corrupt local users
  }
}

function saveLocalUsers() {
  try {
    fs.writeFileSync(LOCAL_USERS_PATH, JSON.stringify(Array.from(localUsers.values()), null, 2));
  } catch {
    // ignore write error
  }
}

loadLocalIssues();
loadLocalUsers();

function seedDemoLocalOfficeIssuesIfMissing() {
  const nowIso = new Date().toISOString();
  const in24h = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const demoIssues = [
    {
      semanticIssueId: "SAN-MIR-RD-2026-0001",
      status: "REPORTED",
      category: "Roads & Bridges Department",
      departmentCode: "RD",
      subcategory: "Potholes and road damage",
      severity: "HIGH",
      description: "Deep waterlogged pothole near Budhagaon Bus Stand causing two-wheeler skids.",
      reportedAddress: "Budhagaon Bus Stand, Miraj Taluka, Sangli",
      areaName: "Budhagaon (CT)",
      villageOrCity: "Budhagaon (CT)",
      latitude: 16.8872,
      longitude: 74.5572,
      hierarchyType: "RURAL",
      districtCode: "SAN",
      districtName: "Sangli",
      responsibleOffice: "Miraj Block Panchayat Samiti - Roads Cell",
      officeId: "RD_SAN_MIR",
      officeName: "Miraj Block Panchayat Samiti - Roads Cell",
      resolutionSource: "GIS_EXACT",
      aiConfidenceScore: 0.94,
      aiEstimatedHours: 48,
      aiResolutionDeadline: in24h,
      supportersCount: 14,
      supportCount: 14,
      createdAt: nowIso,
      beforeMedia: {
        type: "IMAGE",
        url: "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800&q=80",
        thumbnail: "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800&q=80",
      },
      beforeImageKey: "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800&q=80",
      timeline: [
        { status: "REPORTED", actor: "Verified Citizen", timestamp: nowIso, note: "Submitted via live camera GPS lock" },
      ],
    },
    {
      semanticIssueId: "SAN-MIR-RD-2026-0002",
      status: "WORK_ASSIGNED",
      category: "Roads & Bridges Department",
      departmentCode: "RD",
      subcategory: "Damaged footpath / curbstone",
      severity: "MEDIUM",
      description: "Broken concrete stormslab & footpath pavers near Wanlesswadi Main Road.",
      reportedAddress: "Wanlesswadi Main Road, Sangli Ward 12",
      areaName: "Sangli Ward 12 (Wanlesswadi)",
      villageOrCity: "Sangli Ward 12 (Wanlesswadi)",
      latitude: 16.8483,
      longitude: 74.5882,
      hierarchyType: "URBAN",
      districtCode: "SAN",
      districtName: "Sangli",
      responsibleOffice: "Miraj Block Panchayat Samiti - Roads Cell",
      officeId: "RD_SAN_MIR",
      officeName: "Miraj Block Panchayat Samiti - Roads Cell",
      assignedJeId: "MH-SAN-JE-042",
      assignedJeName: "Omkar Deshpande",
      assignedAtEpoch: Math.floor(Date.now() / 1000),
      resolutionSource: "GIS_EXACT",
      aiConfidenceScore: 0.91,
      aiEstimatedHours: 72,
      aiResolutionDeadline: in24h,
      supportersCount: 8,
      supportCount: 8,
      createdAt: nowIso,
      beforeMedia: {
        type: "IMAGE",
        url: "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800&q=80",
        thumbnail: "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800&q=80",
      },
      beforeImageKey: "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=800&q=80",
      timeline: [
        { status: "REPORTED", actor: "Verified Citizen", timestamp: nowIso },
        { status: "WORK_ASSIGNED", actor: "Suresh Chavan", timestamp: nowIso, note: "Assigned to Omkar Deshpande" },
      ],
    },
  ];
  let changed = false;
  for (const d of demoIssues) {
    if (!localIssues.has(d.semanticIssueId)) {
      localIssues.set(d.semanticIssueId, d);
      changed = true;
    }
  }
  if (changed) saveLocalIssues();
}
seedDemoLocalOfficeIssuesIfMissing();

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type,Authorization,X-Correlation-ID,X-Dev-Office-Id,X-Dev-Employee-Id"
  );
}

// =====================================================================
// Local LLD-1 Workforce (Admin + Dept Head + S3 Excel Seed) Store
// =====================================================================
const LOCAL_WORKFORCE_PATH = path.join(__dirname, ".local-workforce.json");
const localDeptOtpSessions = new Map();

function createInitialWorkforceState() {
  const nowIso = new Date().toISOString();
  const departments = [
    {
      PK: "DEPT#MH#SAN", SK: "CODE#RD", GSI1_PK: "DEPT#ALL", GSI1_SK: "MH#SAN#RD", entityType: "DEPARTMENT",
      deptCode: "RD", deptName: "Roads & Bridges Department", stateCode: "MH", stateName: "Maharashtra",
      districtCode: "SAN", districtName: "Sangli", areaType: "BOTH",
      categories: ["Potholes", "Culverts", "Road Surface", "Resurfacing"],
      headName: "Rajesh Deshmukh", headDesignation: "Superintending Engineer", headEmail: "rajesh.deshmukh@maharashtra.gov.in",
      headPhone: "+91 9820011001", aisId: "MH-RD-DH-001", status: "ACTIVE", otpStatus: "VERIFIED",
      officesCount: 2, slaCompliancePct: 91.4, aiResolvedPct: 78.2, createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "DEPT#MH#SAN", SK: "CODE#WS", GSI1_PK: "DEPT#ALL", GSI1_SK: "MH#SAN#WS", entityType: "DEPARTMENT",
      deptCode: "WS", deptName: "Water Supply Department", stateCode: "MH", stateName: "Maharashtra",
      districtCode: "SAN", districtName: "Sangli", areaType: "BOTH",
      categories: ["Pipe Leakage", "Drinking Water", "Valve Repair"],
      headName: "Priya Kulkarni", headDesignation: "Executive Engineer", headEmail: "priya.kulkarni@maharashtra.gov.in",
      headPhone: "+91 9820011002", aisId: "MH-WS-DH-002", status: "ACTIVE", otpStatus: "VERIFIED",
      officesCount: 1, slaCompliancePct: 88.0, aiResolvedPct: 74.5, createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "DEPT#MH#MUS", SK: "CODE#DS", GSI1_PK: "DEPT#ALL", GSI1_SK: "MH#MUS#DS", entityType: "DEPARTMENT",
      deptCode: "DS", deptName: "Stormwater & Drainage Department", stateCode: "MH", stateName: "Maharashtra",
      districtCode: "MUS", districtName: "Mumbai Suburban", areaType: "BOTH",
      categories: ["Drain Blockage", "Storm Drain Slab", "Waterlogging"],
      headName: "Sanjay Patil", headDesignation: "Chief Engineer (SWD)", headEmail: "sanjay.patil@maharashtra.gov.in",
      aisId: "MH-DS-DH-003", status: "ACTIVE", otpStatus: "VERIFIED", officesCount: 0, slaCompliancePct: 84.0, aiResolvedPct: 62.0, createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "DEPT#MH#MUS", SK: "CODE#EL", GSI1_PK: "DEPT#ALL", GSI1_SK: "MH#MUS#EL", entityType: "DEPARTMENT",
      deptCode: "EL", deptName: "Streetlight & Electrical Department", stateCode: "MH", stateName: "Maharashtra",
      districtCode: "MUS", districtName: "Mumbai Suburban", areaType: "BOTH",
      categories: ["Streetlights", "Pole/Wire Hazard", "Transformer"],
      headName: "Anjali Joshi", headDesignation: "Regional Director", headEmail: "anjali.joshi@maharashtra.gov.in",
      aisId: "MH-EL-DH-004", status: "ACTIVE", otpStatus: "VERIFIED", officesCount: 1, slaCompliancePct: 93.1, aiResolvedPct: 81.0, createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "DEPT#MH#SAN", SK: "CODE#SW", GSI1_PK: "DEPT#ALL", GSI1_SK: "MH#SAN#SW", entityType: "DEPARTMENT",
      deptCode: "SW", deptName: "Solid Waste Management Department", stateCode: "MH", stateName: "Maharashtra",
      districtCode: "SAN", districtName: "Sangli", areaType: "BOTH",
      categories: ["Garbage Pile", "Uncollected Waste", "Dead Animal"],
      headName: "Dr. Vikram Shinde", headDesignation: "Commissioner SWM", headEmail: "vikram.shinde@maharashtra.gov.in",
      aisId: "MH-SW-DH-005", status: "ACTIVE", otpStatus: "VERIFIED", officesCount: 0, slaCompliancePct: 95.0, aiResolvedPct: 89.0, createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "DEPT#MH#SAN", SK: "CODE#EN", GSI1_PK: "DEPT#ALL", GSI1_SK: "MH#SAN#EN", entityType: "DEPARTMENT",
      deptCode: "EN", deptName: "Encroachment & Public Spaces", stateCode: "MH", stateName: "Maharashtra",
      districtCode: "SAN", districtName: "Sangli", areaType: "URBAN",
      categories: ["Footpath Encroachment", "Illegal Stall", "Hawkers"],
      headName: "Meena Nair", headDesignation: "Additional Commissioner", headEmail: "meena.nair@maharashtra.gov.in",
      aisId: "MH-EN-DH-006", status: "ACTIVE", otpStatus: "VERIFIED", officesCount: 0, slaCompliancePct: 86.2, aiResolvedPct: 71.0, createdAt: nowIso, updatedAt: nowIso,
    },
  ];
  const offices = [
    {
      PK: "OFFICE#RD_SAN_MIR", SK: "META", GSI1_PK: "DEPT#RD#SAN", GSI1_SK: "OFFICE#RD_SAN_MIR", entityType: "OFFICE",
      officeId: "RD_SAN_MIR", officeCode: "MIR", directoryKey: "SAN|MIR|RD",
      name: "Miraj Block Panchayat Samiti - Roads Cell", deptCode: "RD", stateCode: "MH", districtCode: "SAN", taluka: "Miraj",
      headName: "Suresh Chavan", headDesignation: "Office Head (BDO)", headEmail: "bdo.miraj@maharashtra.gov.in",
      officeType: "BOTH", is24x7: false, coveredAreas: ["Budhagaon (CT)", "Kupwad City", "Bedag", "Arag", "Sangli Ward 12 (Wanlesswadi)"],
      categories: ["POTHOLE", "HIGHWAY_DAMAGE", "CULVERT"], status: "ACTIVE", otpStatus: "VERIFIED", createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "OFFICE#WS_SAN_MIR", SK: "META", GSI1_PK: "DEPT#WS#SAN", GSI1_SK: "OFFICE#WS_SAN_MIR", entityType: "OFFICE",
      officeId: "WS_SAN_MIR", officeCode: "MIR", directoryKey: "SAN|MIR|WS",
      name: "Miraj Rural & Urban Water Supply Office", deptCode: "WS", stateCode: "MH", districtCode: "SAN", taluka: "Miraj",
      headName: "Nitin Pawar", headDesignation: "Sub-Divisional Engineer", headEmail: "ws.miraj@maharashtra.gov.in",
      officeType: "BOTH", is24x7: false, coveredAreas: ["Budhagaon (CT)", "Kupwad City", "Bedag"],
      categories: ["PIPE_LEAK", "CONTAMINATED_WATER", "LOW_PRESSURE"], status: "ACTIVE", otpStatus: "VERIFIED", createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "OFFICE#RD_SAN_ATP", SK: "META", GSI1_PK: "DEPT#RD#SAN", GSI1_SK: "OFFICE#RD_SAN_ATP", entityType: "OFFICE",
      officeId: "RD_SAN_ATP", officeCode: "ATP", directoryKey: "SAN|ATP|RD",
      name: "Block Development Officer, Atpadi Office", deptCode: "RD", stateCode: "MH", districtCode: "SAN", taluka: "Atpadi",
      headName: "Amol Sawant", headDesignation: "BDO Atpadi", headEmail: "bdo.atpadi@maharashtra.gov.in",
      officeType: "RURAL", is24x7: false, coveredAreas: ["Atpadi Village"],
      categories: ["POTHOLE", "CULVERT"], status: "ACTIVE", otpStatus: "PENDING", createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "OFFICE#RD_MUS_KW", SK: "META", GSI1_PK: "DEPT#RD#MUS", GSI1_SK: "OFFICE#RD_MUS_KW", entityType: "OFFICE",
      officeId: "RD_MUS_KW", officeCode: "KW", directoryKey: "MUS|KW|RD",
      name: "Ward K-West Municipal Office", deptCode: "RD", stateCode: "MH", districtCode: "MUS", taluka: "K-West",
      headName: "Sneha Kulkarni", headDesignation: "Assistant Municipal Commissioner", headEmail: "amc.kwest@mcgm.gov.in",
      officeType: "URBAN", is24x7: false, coveredAreas: ["Ward K-West (Andheri West)"],
      categories: ["POTHOLE", "FOOTPATH_REPAIR"], status: "ACTIVE", otpStatus: "VERIFIED", createdAt: nowIso, updatedAt: nowIso,
    },
    {
      PK: "OFFICE#EL_MUS_SUBDIV", SK: "META", GSI1_PK: "DEPT#EL#MUS", GSI1_SK: "OFFICE#EL_MUS_SUBDIV", entityType: "OFFICE",
      officeId: "EL_MUS_SUBDIV", officeCode: "EL_SUBDIV", directoryKey: "MUS|EL_SUBDIV|EL",
      name: "MSEDCL / Adani HT Grid Sub-Division", deptCode: "EL", stateCode: "MH", districtCode: "MUS", taluka: "ALL",
      headName: "Ramesh Iyer", headDesignation: "Executive Engineer", headEmail: "grid.suburban@mahadiscom.gov.in",
      officeType: "DISASTER_SQUAD_24X7", is24x7: true, coveredAreas: ["Ward K-West (Andheri West)", "Ward L (Kurla)"],
      categories: ["STREETLIGHT", "HT_GRID", "OPEN_JUNCTION"], status: "ACTIVE", otpStatus: "VERIFIED", createdAt: nowIso, updatedAt: nowIso,
    },
  ];
  const aiAudits = [
    {
      semanticIssueId: "SAN-MIR-RD-2026-0014", timestamp: nowIso, deptCode: "RD", districtCode: "SAN", officeId: "RD_SAN_MIR",
      outcome: "AUTO_VERIFIED", sceneMatchScore: 94, fixConfidenceScore: 92, categoryVisibility: "HIGH_VISUAL",
      reason: "All 3 gates passed: after photo within 4m shows newly compacted asphalt at Budhagaon Bus Stand.", modelProvider: "GEMINI_FLASH",
    },
    {
      semanticIssueId: "SAN-MIR-WS-2026-0009", timestamp: nowIso, deptCode: "WS", districtCode: "SAN", officeId: "WS_SAN_MIR",
      outcome: "CITIZEN_VOTE", sceneMatchScore: 81, fixConfidenceScore: 76, categoryVisibility: "LOW_VISUAL_UNDERGROUND",
      reason: "Subsurface valve repair routed cleanly to 48h citizen community vote.", modelProvider: "BEDROCK_HAIKU",
    },
  ];
  return {
    departments,
    offices,
    unclaimed: [],
    aiAudits,
    settings: {},
    officeSettings: {},
    officers: [
      {
        employeeId: "MH-SAN-JE-042",
        fullName: "Omkar Deshpande",
        designation: "Junior Engineer (Roads)",
        role: "FIELD_JE",
        officialEmail: "omkar.deshpande@maharashtra.gov.in",
        mobileNumber: "+91 9823042042",
        departmentName: "Roads & Bridges Department",
        officeId: "RD_SAN_MIR",
        officeName: "Miraj Block Panchayat Samiti - Roads Cell",
        state: "Maharashtra (MH)",
        district: "Sangli (SAN)",
        areaType: "BOTH",
        officeHeadName: "Suresh Chavan",
        assignedScope: ["Budhagaon (CT)", "Kupwad City", "Sangli Ward 12 (Wanlesswadi)"],
        trackingEnabled: true,
        status: "ACTIVE",
        liveStatus: "ON_SITE",
        lastLat: 16.8483,
        lastLng: 74.5882,
        lastPingAt: nowIso,
        activeIssuesCount: 1,
        aiPassRate: 94.2,
        closed30d: 18,
        rejectedProofs: 1,
      },
      {
        employeeId: "MH-SAN-JE-043",
        fullName: "Snehal Jadhav",
        designation: "Junior Engineer (Roads)",
        role: "FIELD_JE",
        officialEmail: "snehal.jadhav@maharashtra.gov.in",
        mobileNumber: "+91 9823042043",
        departmentName: "Roads & Bridges Department",
        officeId: "RD_SAN_MIR",
        officeName: "Miraj Block Panchayat Samiti - Roads Cell",
        state: "Maharashtra (MH)",
        district: "Sangli (SAN)",
        areaType: "RURAL",
        officeHeadName: "Suresh Chavan",
        assignedScope: ["Bedag", "Arag"],
        trackingEnabled: true,
        status: "ACTIVE",
        liveStatus: "ON_DUTY",
        lastLat: 16.8091,
        lastLng: 74.7385,
        lastPingAt: nowIso,
        activeIssuesCount: 0,
        aiPassRate: 91.5,
        closed30d: 14,
        rejectedProofs: 1,
      },
      {
        employeeId: "MH-WS-JE-011",
        fullName: "Prasad Patil",
        designation: "Junior Engineer (Water Supply)",
        role: "FIELD_JE",
        officialEmail: "prasad.patil@maharashtra.gov.in",
        mobileNumber: "+91 9823011011",
        departmentName: "Water Supply Department",
        officeId: "WS_SAN_MIR",
        officeName: "Miraj Rural & Urban Water Supply Office",
        state: "Maharashtra (MH)",
        district: "Sangli (SAN)",
        areaType: "BOTH",
        officeHeadName: "Nitin Pawar",
        assignedScope: ["Budhagaon (CT)", "Kupwad City"],
        trackingEnabled: true,
        status: "ACTIVE",
        liveStatus: "ON_DUTY",
        lastLat: 16.8856,
        lastLng: 74.6335,
        lastPingAt: nowIso,
        activeIssuesCount: 0,
        aiPassRate: 96.0,
        closed30d: 11,
        rejectedProofs: 0,
      },
    ],
    dependencies: [],
    killSwitch: {
      PK: "CONFIG#GLOBAL", SK: "SOCIAL_KILL_SWITCH",
      enabled: false, paused: false, reason: "Automated escalation active", updatedAt: nowIso, updatedBy: "System Admin",
    },
    allowedDomains: ["gov.in", "nic.in", "nhai.org"],
  };
}

let wfState = (() => {
  try {
    if (fs.existsSync(LOCAL_WORKFORCE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_WORKFORCE_PATH, "utf8"));
      const def = createInitialWorkforceState();
      parsed.officers ||= def.officers;
      parsed.dependencies ||= [];
      parsed.officeSettings ||= {};
      return parsed;
    }
  } catch {
    // ignore corrupt local state
  }
  return createInitialWorkforceState();
})();

function saveWfState() {
  try {
    fs.writeFileSync(LOCAL_WORKFORCE_PATH, JSON.stringify(wfState, null, 2));
  } catch {
    // ignore disk write error
  }
}

const localSeedRepo = {
  async getDistricts(stateCode) {
    try {
      const p = path.join(ROOT, "infra", "seed-data", "districts.json");
      const all = JSON.parse(fs.readFileSync(p, "utf8"));
      return stateCode ? all.filter((d) => String(d.stateCode).toUpperCase() === stateCode.toUpperCase()) : all;
    } catch {
      return [];
    }
  },
  async getAreas(stateCode, districtCode, taluka, areaType) {
    try {
      const st = String(stateCode || "MH").trim().toUpperCase();
      const dist = String(districtCode || "").trim().toUpperCase();
      const areasDir = path.join(ROOT, "infra", "seed-data", "areas");
      const p = path.join(areasDir, `${st}_${dist}.json`);
      let items = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : [];
      const alreadyExpanded = items.some((i) => i.source === "osm-overpass-v2");
      if (!alreadyExpanded && dist && process.env.DISABLE_LIVE_GEO !== "true") {
        const districts = await this.getDistricts(st);
        const meta = districts.find((d) => String(d.districtCode).toUpperCase() === dist) || {
          districtCode: dist,
          districtName: dist,
        };
        const liveItems = await liveGeoFetcherMod.fetchDistrictAreasFromOverpass(st, meta);
        if (Array.isArray(liveItems) && liveItems.length > 0) {
          const curated = items.filter((i) => !i.source || !String(i.source).startsWith("osm-overpass"));
          const merged = [...curated];
          const seen = new Set(merged.map((m) => String(m.areaName || "").trim().toLowerCase()));
          for (const li of liveItems) {
            const k = String(li.areaName || "").trim().toLowerCase();
            if (k && !seen.has(k)) {
              seen.add(k);
              merged.push(li);
            }
          }
          items = merged;
          fs.mkdirSync(areasDir, { recursive: true });
          fs.writeFileSync(p, JSON.stringify(items, null, 2));
        }
      }
      if (taluka) items = items.filter((a) => (a.taluka || "").toLowerCase() === taluka.toLowerCase());
      if (areaType) items = items.filter((a) => (a.areaType || "").toUpperCase() === areaType.toUpperCase());
      return items;
    } catch {
      return [];
    }
  },
  async getIssueMap(deptCode) {
    try {
      const p = path.join(ROOT, "infra", "seed-data", "issue_map.json");
      const all = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : [];
      if (!deptCode) return all;
      const target = String(deptCode).trim().toUpperCase();
      return all.filter((item) => String(item.deptCode || "").toUpperCase() === target);
    } catch {
      return [];
    }
  },
  async getHighways() {
    try {
      const p = path.join(ROOT, "infra", "seed-data", "highways_nhai_pwd.geojson");
      if (!fs.existsSync(p)) return [];
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.features)) {
        return parsed.features.map((f) => ({
          highwayCode: f?.properties?.highwayCode || f?.properties?.ref || f?.properties?.name || "HW",
          highwayName: f?.properties?.name || f?.properties?.highwayName || "Highway Corridor",
          ownerAgency: f?.properties?.ownerAgency || f?.properties?.authority || "NHAI / PWD",
          districtCodes: Array.isArray(f?.properties?.districtCodes)
            ? f.properties.districtCodes
            : f?.properties?.districtCode
              ? [String(f.properties.districtCode)]
              : ["SAN", "SAT", "KOL", "PUN", "MUS", "MUC"],
          deptCode: f?.properties?.deptCode || "RD",
        }));
      }
      return [];
    } catch { return []; }
  },
  async getDistrictBoundary(districtCode) {
    try {
      const target = String(districtCode || "").trim().toUpperCase();
      const p = path.join(ROOT, "infra", "seed-data", "district_boundaries.json");
      const all = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
      if (all[target]) return all[target];
      if (target && process.env.DISABLE_LIVE_GEO !== "true") {
        const districts = await this.getDistricts("MH");
        const meta = districts.find((d) => String(d.districtCode).toUpperCase() === target);
        if (meta) {
          const fetched = await liveGeoFetcherMod.fetchDistrictBoundaryFromNominatim(
            target,
            meta.districtName,
            meta.stateName || "Maharashtra"
          );
          if (fetched) {
            all[target] = fetched;
            fs.writeFileSync(p, JSON.stringify(all, null, 2));
            return fetched;
          }
        }
      }
      return null;
    } catch { return null; }
  },
};

const localAdminRepo = {
  async listAllDepartments() { return [...wfState.departments]; },
  async getDepartment(st, dist, dept) {
    return wfState.departments.find((d) => d.stateCode === st && d.districtCode === dist && d.deptCode === dept) || null;
  },
  async findDepartmentsByCode(deptCode, districtCode) {
    const dc = deptCode.toUpperCase();
    const dist = districtCode ? districtCode.toUpperCase() : undefined;
    return wfState.departments.filter((d) => d.deptCode === dc && (!dist || d.districtCode === dist));
  },
  async createDepartment(entity) {
    if (wfState.departments.some((d) => d.stateCode === entity.stateCode && d.districtCode === entity.districtCode && d.deptCode === entity.deptCode)) {
      const err = new Error("Department already exists");
      err.statusCode = 409;
      throw err;
    }
    const stored = { ...entity, PK: `DEPT#${entity.stateCode}#${entity.districtCode}`, SK: `CODE#${entity.deptCode}`, GSI1_PK: "DEPT#ALL", GSI1_SK: `${entity.stateCode}#${entity.districtCode}#${entity.deptCode}`, entityType: "DEPARTMENT" };
    wfState.departments.push(stored);
    saveWfState();
    return stored;
  },
  async updateDepartment(st, dist, dept, updates) {
    const idx = wfState.departments.findIndex((d) => d.stateCode === st && d.districtCode === dist && d.deptCode === dept);
    if (idx < 0) throw new Error("Department not found");
    wfState.departments[idx] = { ...wfState.departments[idx], ...updates };
    saveWfState();
    return wfState.departments[idx];
  },
  async listOfficesByDepartment(deptCode, districtCode) {
    return wfState.offices.filter((o) => o.deptCode === deptCode.toUpperCase() && o.districtCode === districtCode.toUpperCase());
  },
  async listAiAudits(filters = {}) {
    let items = [...wfState.aiAudits];
    if (filters.outcome) items = items.filter((a) => (a.outcome || "").toUpperCase() === filters.outcome.trim().toUpperCase());
    if (filters.q) {
      const q = filters.q.trim().toLowerCase();
      items = items.filter((a) => [a.semanticIssueId, a.outcome, a.deptCode, a.districtCode, a.officeId, a.reason, a.modelProvider].filter(Boolean).join(" ").toLowerCase().includes(q));
    }
    return items;
  },
  async getKillSwitch() { return wfState.killSwitch; },
  async putKillSwitch(entity) { wfState.killSwitch = { ...entity }; saveWfState(); return wfState.killSwitch; },
  async countFraudQueue() { return Array.from(localIssues.values()).filter((i) => i.status === "RED_FLAGGED").length; },
  async countPendingSlaIssues() { return Array.from(localIssues.values()).filter((i) => i.status === "REPORTED" || i.status === "REOPENED").length; },
  async getGlobalAllowedEmailDomains() { return wfState.allowedDomains; },
};

const localDeptAdminRepo = {
  async listOffices(deptCode, districtCode) {
    return wfState.offices.filter((o) => o.deptCode === deptCode.toUpperCase() && (!districtCode || districtCode === "ALL" || o.districtCode === districtCode.toUpperCase()));
  },
  async getOffice(officeId) { return wfState.offices.find((o) => o.officeId === officeId) || null; },
  async createOffice(entity) { wfState.offices.push(entity); saveWfState(); return entity; },
  async updateOffice(officeId, updates) {
    const idx = wfState.offices.findIndex((o) => o.officeId === officeId);
    if (idx < 0) throw new Error("Office not found");
    wfState.offices[idx] = { ...wfState.offices[idx], ...updates };
    saveWfState();
    return wfState.offices[idx];
  },
  async recordOtpResend(officeId, ts) { return this.updateOffice(officeId, { otpStatus: "RESENT", otpResentAt: ts }); },
  async listUnclaimedIssues(deptCode, districtCode) {
    return wfState.unclaimed.filter((u) => u.deptCode === deptCode.toUpperCase() && (!districtCode || districtCode === "ALL" || u.districtCode === districtCode.toUpperCase()));
  },
  async getUnclaimedIssue(deptCode, districtCode, semanticId) {
    return wfState.unclaimed.find((u) => u.deptCode === deptCode && u.districtCode === districtCode && u.semanticIssueId === semanticId) || null;
  },
  async putUnclaimedIssue(entity) { wfState.unclaimed.push(entity); saveWfState(); },
  async assignUnclaimedIssue(params) {
    wfState.unclaimed = wfState.unclaimed.filter((u) => u.semanticIssueId !== params.semanticIssueId);
    const iss = localIssues.get(params.semanticIssueId);
    if (iss) { iss.officeId = params.officeId; saveLocalIssues(); }
    saveWfState();
  },
  async routeIssueToOffice() {},
  async listDeptIssues(deptCode, districtCode) {
    return Array.from(localIssues.values())
      .filter((i) => (!deptCode || deptCode === "ALL" || (i.departmentCode || i.categoryCode) === deptCode) && (!districtCode || districtCode === "ALL" || i.districtCode === districtCode))
      .map((i) => ({ semanticIssueId: i.semanticIssueId, deptCode: i.departmentCode || "RD", districtCode: i.districtCode || "SAN", officeId: i.officeId || "", status: i.status, severity: i.severity, subcategory: i.subcategory, reportedAt: i.createdAt, slaDeadlineEpoch: Math.floor(Date.parse(i.aiResolutionDeadline || i.createdAt || new Date().toISOString()) / 1000) }));
  },
  async listPendingSlaIssues(deptCode, districtCode) {
    return (await this.listDeptIssues(deptCode, districtCode)).filter((i) => i.status === "REPORTED" || i.status === "REOPENED");
  },
  async recordEscalationNudge(semanticIssueId, nowIso) { return { semanticIssueId, nudgeCount: 1, lastNudgeAt: nowIso }; },
  async getDeptSettings(st, dist, dept) { return wfState.settings[`${st}|${dist}|${dept}`] || null; },
  async upsertDeptSettings(entity) { wfState.settings[`${entity.stateCode}|${entity.districtCode}|${entity.deptCode}`] = entity; saveWfState(); return entity; },
  async getGlobalAllowedEmailDomains() { return wfState.allowedDomains; },
};

const localDeptService = new workforceDeptSvcMod.DeptServiceImpl(localDeptAdminRepo, localSeedRepo);
const localAdminService = new workforceAdminSvcMod.AdminServiceImpl(localAdminRepo);
const localWorkforceHandler = workforceControllerMod.createDeptHandler(localDeptService, localAdminService);

function toWorkforceIssueRecord(iss) {
  if (!iss) return null;
  const officeId = iss.officeId || `${iss.departmentCode || "RD"}_${iss.districtCode || "SAN"}_MIR`;
  return {
    semanticIssueId: iss.semanticIssueId,
    title: iss.title || iss.subcategory || "Civic Issue",
    description: iss.description || iss.aiSummary || "",
    category: iss.subcategory || iss.categoryCode || iss.departmentCode || "POTHOLE",
    deptCode: iss.departmentCode || iss.categoryCode || "RD",
    officeId,
    officeName: iss.officeName || "Miraj Office",
    districtCode: iss.districtCode || "SAN",
    villageOrCity: iss.villageOrCity || iss.areaName || "Sangli",
    reportedAddress: iss.reportedAddress || iss.address || "Sangli District",
    status: iss.status || "REPORTED",
    priority: iss.severity || "MEDIUM",
    executionTrack: iss.executionTrack,
    beforeImageKey: iss.beforeMedia?.trackingId || iss.beforeImageKey,
    beforeThumbnailKey: iss.beforeMedia?.thumbnail || iss.beforeMedia?.url,
    afterImageKey: iss.afterMedia?.trackingId || iss.afterImageKey,
    afterThumbnailKey: iss.afterMedia?.thumbnail || iss.afterMedia?.url,
    beforeLat: Number(iss.latitude ?? iss.beforeLat ?? 16.8483),
    beforeLng: Number(iss.longitude ?? iss.beforeLng ?? 74.5882),
    createdAt: iss.createdAt || new Date().toISOString(),
    acknowledgedAt: iss.acknowledgedAt,
    assignedJeId: iss.assignedJeId,
    assignedJeName: iss.assignedJeName,
    assignedAtEpoch: iss.assignedAtEpoch,
    slaDeadlineAt: iss.aiResolutionDeadline || iss.slaDeadlineAt,
    slaDeadlineEpoch: iss.aiResolutionDeadline
      ? Math.floor(Date.parse(iss.aiResolutionDeadline) / 1000)
      : undefined,
    supportersCount: iss.supportersCount ?? 1,
    aiVerificationResult: iss.aiVerificationResult,
    timeline: iss.timeline || [],
    citizenDisputeDeadline: iss.citizenDisputeDeadline,
    repeatDefectFlag: Boolean(iss.repeatDefectFlag),
  };
}

const localOfficeJeRepo = {
  async getOfficeMetadata(officeId) {
    const found = wfState.offices.find((o) => o.officeId === officeId);
    const deptCode = found?.deptCode || officeId.split("_")[0] || "RD";
    const districtCode = found?.districtCode || officeId.split("_")[1] || "SAN";
    const dept = wfState.departments.find((d) => d.deptCode === deptCode);
    const rawType = String(found?.officeType || "BOTH").toUpperCase();
    return {
      officeId,
      officeName: found?.name || `${officeId} Office`,
      deptCode,
      departmentName: dept?.deptName || `${deptCode} Department`,
      state: "Maharashtra (MH)",
      district: `${districtCode === "SAN" ? "Sangli" : districtCode} (${districtCode})`,
      districtCode,
      areaType: rawType === "URBAN" || rawType === "RURAL" ? rawType : "BOTH",
      officeHeadName: found?.headName || "Office Head",
      officeHeadUserId: `off_${officeId.toLowerCase()}`,
      villagesOrCitiesCovered: found?.coveredAreas || [],
      issuesSolved: found?.categories || [],
      settings: wfState.officeSettings[officeId] || {
        workingHours: "09:30 AM – 06:00 PM",
        slaWarningSms: true,
        aiRejectEmail: true,
        citizenDisputePush: true,
        defaultLiveTracking: true,
      },
    };
  },
  async saveOfficeSettings(officeId, settings) {
    wfState.officeSettings[officeId] = settings;
    saveWfState();
  },
  async listOfficeIssues(officeId) {
    return Array.from(localIssues.values())
      .map(toWorkforceIssueRecord)
      .filter((i) => i && i.officeId === officeId);
  },
  async getIssueById(id) {
    const raw = localIssues.get(id);
    if (!raw) return null;
    return toWorkforceIssueRecord(raw);
  },
  async getMediaKeyByTrackingId(id) {
    const rec = getLocalMedia(id);
    if (!rec) return null;
    return { s3Bucket: "local-dev", s3RawKey: id };
  },
  async signS3Key(key) {
    if (!key) return undefined;
    if (String(key).startsWith("http://") || String(key).startsWith("https://") || String(key).startsWith("data:")) {
      return key;
    }
    return `http://127.0.0.1:${PORT}/local-s3/${encodeURIComponent(String(key))}`;
  },
  async acknowledgeIssue(id, actor, note) {
    const iss = localIssues.get(id);
    if (!iss) throw new Error(`Issue ${id} not found`);
    const now = new Date().toISOString();
    iss.status = "ACKNOWLEDGED";
    iss.acknowledgedAt = now;
    iss.timeline = [...(iss.timeline || []), { status: "ACKNOWLEDGED", actor, timestamp: now, note: note || "Acknowledged by Office Head" }];
    saveLocalIssues();
    return now;
  },
  async assignIssuesToJe(ids, officer, actor) {
    const now = new Date().toISOString();
    for (const id of ids) {
      const iss = localIssues.get(id);
      if (!iss) continue;
      iss.status = "WORK_ASSIGNED";
      iss.assignedJeId = officer.employeeId;
      iss.assignedJeName = officer.fullName;
      iss.delegatedToName = officer.fullName;
      iss.assignedAtEpoch = Math.floor(Date.now() / 1000);
      iss.timeline = [...(iss.timeline || []), { status: "WORK_ASSIGNED", actor, timestamp: now, note: `Assigned to ${officer.fullName}` }];
      officer.activeIssuesCount = (officer.activeIssuesCount || 0) + 1;
    }
    saveLocalIssues();
    saveWfState();
    return ids.length;
  },
  async transferIssue(id, _fromOff, toOff, dept, reason, actor) {
    const iss = localIssues.get(id);
    if (!iss) return;
    iss.status = "TRANSFERRED";
    iss.officeId = toOff;
    iss.departmentCode = dept;
    iss.timeline = [...(iss.timeline || []), { status: "TRANSFERRED", actor, timestamp: new Date().toISOString(), note: reason }];
    saveLocalIssues();
  },
  async respondToTransfer(id, _off, action, officer, reason, actor) {
    const iss = localIssues.get(id);
    if (!iss) return "ACKNOWLEDGED";
    iss.status = action === "ACCEPT" ? (officer ? "WORK_ASSIGNED" : "ACKNOWLEDGED") : "RETURNED";
    if (officer) {
      iss.assignedJeId = officer.employeeId;
      iss.assignedJeName = officer.fullName;
    }
    iss.timeline = [...(iss.timeline || []), { status: iss.status, actor, timestamp: new Date().toISOString(), note: reason }];
    saveLocalIssues();
    return iss.status;
  },
  async createBlockedDependency(params) {
    wfState.dependencies.push({
      linkedTicketId: params.linkedTicketId,
      parentIssueId: params.parentIssueId,
      requesterOfficeId: params.requesterOfficeId,
      blockingOfficeId: params.blockingOfficeId,
      blockingDeptCode: params.blockingDeptCode,
      blockerReason: params.blockerReason,
      slaPausedAt: params.slaPausedAt,
      depSlaDeadline: params.depSlaDeadline,
      status: "WAITING_ACK",
    });
    const iss = localIssues.get(params.parentIssueId);
    if (iss) {
      iss.status = "BLOCKED_DEPENDENCY";
      iss.timeline = [...(iss.timeline || []), { status: "BLOCKED_DEPENDENCY", actor: params.actor, timestamp: new Date().toISOString(), note: params.blockerReason }];
      saveLocalIssues();
    }
    saveWfState();
  },
  async clearBlockedDependency(params) {
    const dep = wfState.dependencies.find((d) => d.linkedTicketId === params.linkedTicketId);
    if (dep) dep.status = "CLEARED";
    const iss = localIssues.get(params.parentIssueId);
    if (iss) {
      iss.status = "WORK_ASSIGNED";
      iss.timeline = [...(iss.timeline || []), { status: "WORK_ASSIGNED", actor: params.actor, timestamp: new Date().toISOString(), note: params.remarks || "Dependency cleared" }];
      saveLocalIssues();
    }
    saveWfState();
  },
  async listOfficeDependencies(officeId) {
    return {
      waitingOnOthers: wfState.dependencies.filter((d) => d.requesterOfficeId === officeId),
      blockingOthers: wfState.dependencies.filter((d) => d.blockingOfficeId === officeId),
    };
  },
  async discardOrRejectFlag(id, action, remarks, actor) {
    const iss = localIssues.get(id);
    const next = action === "DISCARD" ? "DISCARDED" : "WORK_ASSIGNED";
    if (iss) {
      iss.status = next;
      iss.timeline = [...(iss.timeline || []), { status: next, actor, timestamp: new Date().toISOString(), note: remarks }];
      saveLocalIssues();
    }
    return next;
  },
  async listFieldOfficers(officeId) {
    return wfState.officers.filter((o) => o.officeId === officeId);
  },
  async getFieldOfficer(officeId, employeeId) {
    return wfState.officers.find((o) => o.officeId === officeId && o.employeeId === employeeId) || null;
  },
  async createFieldOfficer(officer) {
    wfState.officers.push(officer);
    saveWfState();
  },
  async updateFieldOfficerStatus(officeId, employeeId, status) {
    const off = wfState.officers.find((o) => o.officeId === officeId && o.employeeId === employeeId);
    if (off) {
      off.status = status;
      saveWfState();
    }
  },
  async updateFieldOfficerLocation(officeId, employeeId, lat, lng, recordedAt) {
    const off = wfState.officers.find((o) => o.officeId === officeId && o.employeeId === employeeId);
    if (off) {
      off.lastLat = lat;
      off.lastLng = lng;
      off.lastPingAt = recordedAt;
      off.liveStatus = "ON_SITE";
      saveWfState();
    }
  },
  async listJeTasks(officeId, employeeId) {
    return Array.from(localIssues.values())
      .map(toWorkforceIssueRecord)
      .filter((i) => i && i.officeId === officeId && (!i.assignedJeId || i.assignedJeId === employeeId));
  },
  async selectJeExecutionTrack(id, track, nextStatus, slaDeadlineAt, _epoch, actor) {
    const iss = localIssues.get(id);
    if (!iss) return;
    iss.executionTrack = track;
    iss.status = nextStatus;
    iss.aiResolutionDeadline = slaDeadlineAt;
    iss.timeline = [...(iss.timeline || []), { status: nextStatus, actor, timestamp: new Date().toISOString(), note: `Track ${track} selected` }];
    saveLocalIssues();
  },
  async markJeRedFlagged(id, reasonCode, remarks, _proofKey, actor) {
    const iss = localIssues.get(id);
    if (!iss) return;
    iss.status = "RED_FLAGGED";
    iss.redFlag = { reasonCode, explanation: remarks, flaggedByOfficerName: actor, flaggedAt: new Date().toISOString() };
    iss.timeline = [...(iss.timeline || []), { status: "RED_FLAGGED", actor, timestamp: new Date().toISOString(), note: remarks }];
    saveLocalIssues();
  },
  async postJeProgressUpdate(id, nextStatus, note, actor) {
    const iss = localIssues.get(id);
    const timestamp = new Date().toISOString();
    if (iss) {
      iss.status = nextStatus;
      iss.timeline = [...(iss.timeline || []), { status: nextStatus, actor, timestamp, note }];
      saveLocalIssues();
    }
    return { status: nextStatus, timestamp };
  },
  async recordAiVerificationOutcome(params) {
    const iss = localIssues.get(params.semanticIssueId);
    if (!iss) return;
    iss.status = params.nextStatus;
    iss.aiVerificationResult = params.result;
    if (params.citizenDisputeDeadline) iss.citizenDisputeDeadline = params.citizenDisputeDeadline;
    if (params.afterImageKey) {
      const url = `http://127.0.0.1:${PORT}/local-s3/${encodeURIComponent(params.afterImageKey)}`;
      iss.afterMedia = { type: "IMAGE", url, thumbnail: url, submittedBy: params.actor, submittedAt: new Date().toISOString(), resolutionNotes: params.remarks || "AI verified proof" };
    }
    iss.timeline = [...(iss.timeline || []), { status: params.nextStatus, actor: params.actor, timestamp: new Date().toISOString(), note: params.result.reasoning }];
    saveLocalIssues();
  },
  async listAiAuditHistoryForJe() {
    return wfState.aiAudits || [];
  },
  async publishWorkforceEvent() {},
};

const localGisTransferClient = {
  async resolveOfficeForDept(_lat, _lng, deptCode) {
    const found = wfState.offices.find((o) => o.deptCode === String(deptCode || "").toUpperCase());
    return found ? { officeId: found.officeId, officeName: found.name } : null;
  },
};

const localAiVerificationClient = {
  async verifyFix(payload, correlationId) {
    try {
      const resp = await fetch(`${process.env.AI_GATEWAY_LOCAL_URL}/internal/v1/ai/verify-fix`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Correlation-ID": correlationId },
        body: JSON.stringify(payload),
      });
      const json = await resp.json();
      if (json?.success && json.data) return json.data;
    } catch {
      // Fallback when local Python AI service is unavailable
    }
    return {
      decision: "CLOSED_AI_VERIFIED",
      gate1Passed: true,
      gate1FailureReason: null,
      distanceMeters: 4.2,
      pHashDistance: 14,
      clarityScore: 88,
      sceneMatchScore: 91,
      fixConfidenceScore: 90,
      categoryVisibility: "VISUAL",
      reasoning: "Resolution proof accepted in local verification mode.",
      providerUsed: "GEMINI_FLASH",
    };
  },
};

const localWorkforceOpsHandler = workforceOpsControllerMod.createWorkforceHandler(
  new workforceOfficeSvcMod.OfficeServiceImpl(localOfficeJeRepo, localGisTransferClient, localSeedRepo),
  new workforceJeSvcMod.JeServiceImpl(localOfficeJeRepo, localAiVerificationClient)
);

const localReverseGeoCache = new Map();

async function cachedReverseGeocode(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || process.env.DISABLE_LIVE_GEO === "true") {
    return null;
  }
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (localReverseGeoCache.has(cacheKey)) {
    return localReverseGeoCache.get(cacheKey);
  }
  const res = await liveGeoFetcherMod.reverseGeocodeNominatim(lat, lng);
  if (res) {
    localReverseGeoCache.set(cacheKey, res);
  }
  return res;
}

async function resolveWorkforceOfficeForCoords({ lat, lng, deptCode, severity, gis, fb }) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  let districtCode = gis?.territoryMatched && gis?.district?.code ? gis.district.code : undefined;
  let districtName = gis?.territoryMatched && gis?.district?.name ? gis.district.name : undefined;
  const revGeo = await cachedReverseGeocode(numLat, numLng);

  try {
    const bPath = path.join(ROOT, "infra", "seed-data", "district_boundaries.json");
    const dPath = path.join(ROOT, "infra", "seed-data", "districts.json");
    const boundaries = fs.existsSync(bPath) ? JSON.parse(fs.readFileSync(bPath, "utf8")) : {};
    const districtsList = fs.existsSync(dPath) ? JSON.parse(fs.readFileSync(dPath, "utf8")) : [];
    if (!districtCode && revGeo?.districtName) {
      const targetDist = revGeo.districtName.toLowerCase();
      const matchedDist = districtsList.find(
        (d) =>
          String(d.districtName).toLowerCase().includes(targetDist) ||
          targetDist.includes(String(d.districtName).toLowerCase())
      );
      if (matchedDist) {
        districtCode = matchedDist.districtCode;
        districtName = matchedDist.districtName;
      }
    }
    if (!districtCode && Number.isFinite(numLat) && Number.isFinite(numLng)) {
      for (const [code, b] of Object.entries(boundaries)) {
        const [[s, w], [n, e]] = b.bounds || [[0, 0], [0, 0]];
        if (numLat >= s && numLat <= n && numLng >= w && numLng <= e) {
          districtCode = code;
          const meta = districtsList.find((d) => d.districtCode === code);
          districtName = meta?.districtName || code;
          break;
        }
      }
    }
    if (!districtCode && districtsList.length > 0 && Number.isFinite(numLat) && Number.isFinite(numLng)) {
      let best = null;
      let bestDist = Infinity;
      for (const d of districtsList) {
        if (typeof d.lat !== "number" || typeof d.lng !== "number") continue;
        const dist = haversineMeters(numLat, numLng, d.lat, d.lng);
        if (dist < bestDist) {
          bestDist = dist;
          best = d;
        }
      }
      if (best && bestDist < 120000) {
        districtCode = best.districtCode;
        districtName = best.districtName;
      }
    }
  } catch {
    // ignore seed lookup error
  }

  districtCode ||= fb?.districtCode && fb.districtCode !== "UNV" ? fb.districtCode : "SAN";
  districtName ||= revGeo?.districtName || fb?.districtName || districtCode;

  let nearestArea = null;
  let allAreas = [];
  try {
    const aPath = path.join(ROOT, "infra", "seed-data", "areas", `MH_${districtCode}.json`);
    if (fs.existsSync(aPath)) {
      allAreas = JSON.parse(fs.readFileSync(aPath, "utf8"));
      if (Number.isFinite(numLat) && Number.isFinite(numLng)) {
        let bestDist = Infinity;
        for (const a of allAreas) {
          if (typeof a.lat !== "number" || typeof a.lng !== "number") continue;
          const d = haversineMeters(numLat, numLng, a.lat, a.lng);
          if (d < bestDist) {
            bestDist = d;
            nearestArea = a;
          }
        }
      }
    }
  } catch {
    // ignore area load error
  }

  const resolvedAreaName = revGeo?.villageOrCity || nearestArea?.areaName;
  const activeOffices = wfState.offices.filter(
    (o) => o.status === "ACTIVE" && o.deptCode === String(deptCode || "RD").toUpperCase() && o.districtCode === districtCode
  );
  let matchedOffice = null;
  if (String(severity || "").toUpperCase() === "CRITICAL") {
    matchedOffice = activeOffices.find((o) => o.is24x7 || String(o.officeType || "").includes("24X7")) || null;
  }
  if (!matchedOffice && (resolvedAreaName || nearestArea?.areaName)) {
    const targets = [resolvedAreaName, nearestArea?.areaName]
      .filter(Boolean)
      .map((s) => String(s).trim().toLowerCase());
    matchedOffice = activeOffices.find((o) =>
      (o.coveredAreas || []).some((ca) => {
        const cleanCa = String(ca).trim().toLowerCase();
        return targets.some((t) => cleanCa === t || cleanCa.includes(t) || t.includes(cleanCa));
      })
    ) || null;
  }
  if (!matchedOffice && gis?.territoryMatched && gis?.responsibleOffice?.officeId) {
    matchedOffice = activeOffices.find((o) => o.officeId === gis.responsibleOffice.officeId) || null;
  }
  if (!matchedOffice && activeOffices.length > 0 && Number.isFinite(numLat) && Number.isFinite(numLng)) {
    // Pick nearest active office in district using coveredAreas centroids
    let bestOfficeDist = Infinity;
    for (const off of activeOffices) {
      for (const areaName of off.coveredAreas || []) {
        const meta = allAreas.find((a) => String(a.areaName).toLowerCase() === String(areaName).toLowerCase());
        if (meta && typeof meta.lat === "number" && typeof meta.lng === "number") {
          const d = haversineMeters(numLat, numLng, meta.lat, meta.lng);
          if (d < bestOfficeDist) {
            bestOfficeDist = d;
            matchedOffice = off;
          }
        }
      }
    }
  }

  const detectedHierarchy =
    revGeo && revGeo.areaType !== "UNKNOWN"
      ? revGeo.areaType
      : nearestArea?.areaType === "RURAL"
      ? "RURAL"
      : gis?.hierarchyType || fb?.hierarchyType || "URBAN";

  return {
    districtCode,
    districtName,
    areaName: resolvedAreaName,
    hierarchyType: detectedHierarchy,
    matchedOffice,
  };
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function envelope(data, message, pathName, correlationId, statusCode = 200) {
  return {
    success: statusCode >= 200 && statusCode < 300,
    statusCode,
    message,
    data,
    error: null,
    metadata: {
      timestamp: new Date().toISOString(),
      correlationId: correlationId || `corr-${Date.now()}`,
      path: pathName,
      version: "v1",
    },
  };
}

function getLocalUserId(req) {
  const authHeader = String(req.headers?.authorization || "");
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const parts = token.split(".");
    if (parts.length >= 2) {
      try {
        const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
        if (payload?.sub) return String(payload.sub);
      } catch {
        // ignore invalid token payload in local mode
      }
    }
  }
  return "cit_local_01";
}

function toApiGwEvent(req, url, body, authContext) {
  const queryStringParameters = {};
  for (const [k, v] of url.searchParams.entries()) {
    queryStringParameters[k] = v;
  }
  return {
    version: "2.0",
    routeKey: `${req.method} ${url.pathname}`,
    rawPath: url.pathname,
    rawQueryString: url.search.replace(/^\?/, ""),
    headers: req.headers,
    queryStringParameters,
    requestContext: {
      http: { method: req.method, path: url.pathname },
      ...(authContext ? { authorizer: { lambda: authContext } } : {}),
    },
    body: body || undefined,
    isBase64Encoded: false,
  };
}

function sendLambdaResponse(res, lambdaRes) {
  setCorsHeaders(res);
  const statusCode = lambdaRes?.statusCode || 200;
  const headers = lambdaRes?.headers || {};
  for (const [k, v] of Object.entries(headers)) {
    res.setHeader(k, String(v));
  }
  res.statusCode = statusCode;
  res.end(lambdaRes?.body || "");
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

async function callRealGis(latitude, longitude, departmentCode, aiAssetHint, correlationId) {
  const lambdaRes = await gisHandler({
    version: "2.0",
    routeKey: "POST /v1/gis/resolve-jurisdiction",
    rawPath: "/v1/gis/resolve-jurisdiction",
    headers: { "content-type": "application/json", "x-correlation-id": correlationId },
    requestContext: { http: { method: "POST", path: "/v1/gis/resolve-jurisdiction" } },
    body: JSON.stringify({ latitude, longitude, departmentCode, aiAssetHint }),
    isBase64Encoded: false,
  });
  const parsed = JSON.parse(lambdaRes.body || "{}");
  return parsed.data;
}

async function callAiFallbackOffice(payload, ai, dept, correlationId) {
  try {
    const resp = await fetch(`${process.env.AI_GATEWAY_LOCAL_URL}/internal/v1/ai/fallback-office`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Correlation-ID": correlationId },
      body: JSON.stringify({
        latitude: payload.latitude,
        longitude: payload.longitude,
        reverseGeocodedAddress: payload.reportedAddress || "",
        departmentCode: dept,
        departmentName: ai.departmentName,
        infrastructureAssetHint: ai.infrastructureAssetHint,
        predictedOfficeType: ai.predictedOfficeType,
      }),
    });
    const json = await resp.json();
    if (json?.success && json.data) return json.data;
  } catch {
    // fallback silently
  }
  return null;
}

async function callRealAiAnalyze(mediaRec, payload, correlationId) {
  const aiUrl = `${process.env.AI_GATEWAY_LOCAL_URL}/internal/v1/ai/analyze`;
  let resp;
  try {
    resp = await fetch(aiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Correlation-ID": correlationId },
      body: JSON.stringify({
        mediaTrackingId: mediaRec.trackingId,
        mediaType: mediaRec.mediaType,
        s3Bucket: "local-memory",
        keyframeKeys: [mediaRec.trackingId],
        citizenDescription: payload.description || "",
        reverseGeocodedAddress: payload.reportedAddress || "",
        latitude: payload.latitude,
        longitude: payload.longitude,
        inlineImageBase64: mediaRec.keyframeBase64 || mediaRec.base64,
      }),
    });
  } catch (networkErr) {
    console.warn(`[local-api-gateway] AI gateway unreachable at ${aiUrl} (${networkErr?.message || networkErr}); using local heuristic fallback.`);
    const desc = String(payload.description || "").toLowerCase();
    let departmentCode = "RD";
    let departmentName = "Roads & Bridges Department";
    let subcategory = "Pothole / Road Damage";
    let infrastructureAssetHint = "MUNICIPAL_STREET";
    if (desc.includes("water") || desc.includes("pipe") || desc.includes("leak")) {
      departmentCode = "WS";
      departmentName = "Water Supply Department";
      subcategory = "Pipeline Leak";
      infrastructureAssetHint = "MUNICIPAL_WATER_MAIN";
    } else if (desc.includes("drain") || desc.includes("sewer") || desc.includes("manhole")) {
      departmentCode = "DS";
      departmentName = "Drainage & Sewerage Department";
      subcategory = "Blocked Drain / Manhole";
      infrastructureAssetHint = "SEWER_MANHOLE";
    } else if (desc.includes("light") || desc.includes("electric") || desc.includes("pole")) {
      departmentCode = "EL";
      departmentName = "Electricity & Streetlights";
      subcategory = "Streetlight Outage";
      infrastructureAssetHint = "MUNICIPAL_STREETLIGHT";
    } else if (desc.includes("garbage") || desc.includes("waste") || desc.includes("trash")) {
      departmentCode = "SW";
      departmentName = "Solid Waste Management";
      subcategory = "Uncollected Garbage Dump";
      infrastructureAssetHint = "SOLID_WASTE_DUMP";
    }
    return {
      departmentCode,
      departmentName,
      subcategory,
      infrastructureAssetHint,
      predictedOfficeType: "Municipal Ward Office",
      aiRoutingReasoning: "Local fallback classification (start ai-gateway-service on port 8000 for live Vision AI).",
      severity: "HIGH",
      visualScale: "MEDIUM",
      aiEstimatedHours: 24,
      confidence: 0.78,
      providerUsed: "LOCAL_FALLBACK",
      cacheHit: false,
      detectedLabels: ["Outdoors", "Civic"],
    };
  }
  const json = await resp.json();
  if (!json.success) {
    const err = new Error(json.error?.details || json.message || "AI analysis failed");
    err.statusCode = json.statusCode || 500;
    err.errorCode = json.error?.errorCode || "AI_ERROR";
    throw err;
  }
  return json.data;
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;
  const method = (req.method || "GET").toUpperCase();
  const correlationId = String(req.headers["x-correlation-id"] || `corr-${Date.now()}`);
  const rawBuf = method === "GET" || method === "HEAD" ? Buffer.alloc(0) : await readRawBody(req);
  const bodyStr = pathname.startsWith("/local-s3/") ? "" : rawBuf.toString("utf8");

  try {
    if (method === "GET" && pathname === "/v1/public/health") {
      return sendJson(
        res,
        200,
        envelope(
          {
            mode: USE_LOCAL_STORE ? "local-hybrid" : "aws",
            aiGatewayUrl: process.env.AI_GATEWAY_LOCAL_URL,
            gisLocalUrl: process.env.GIS_LOCAL_URL,
          },
          "JanSetu local API gateway is running.",
          pathname,
          correlationId,
          200
        )
      );
    }

    // GIS service always runs locally in-memory via Turf.js
    if (pathname === "/v1/gis/resolve-jurisdiction") {
      const result = await gisHandler(toApiGwEvent(req, url, bodyStr));
      return sendLambdaResponse(res, result);
    }

    // Local S3 upload/read endpoints when running without AWS credentials
    if (USE_LOCAL_STORE && pathname.startsWith("/local-s3/")) {
      const rawTail = pathname.replace("/local-s3/", "");
      const isKeyframeSub = rawTail.endsWith("/keyframe");
      const trackingId = decodeURIComponent(isKeyframeSub ? rawTail.slice(0, -"/keyframe".length) : rawTail);
      const rec = getLocalMedia(trackingId);
      if (isKeyframeSub && method === "POST") {
        if (!rec) return sendJson(res, 404, { error: "Not found" });
        try {
          const parsedKf = JSON.parse(rawBuf.toString("utf8") || "{}");
          if (parsedKf.keyframeBase64) {
            rec.keyframeBase64 = String(parsedKf.keyframeBase64);
            saveLocalMedia(rec);
          }
        } catch {
          // ignore malformed keyframe JSON
        }
        return sendJson(res, 200, { ok: true });
      }
      if (isKeyframeSub && method === "GET") {
        if (rec?.keyframeBase64) {
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/jpeg");
          return res.end(Buffer.from(rec.keyframeBase64, "base64"));
        }
      }
      if (method === "PUT") {
        if (!rec) return sendJson(res, 404, { error: "Not found" });
        rec.buffer = rawBuf;
        rec.base64 = rawBuf.toString("base64");
        rec.dataUrl = `data:${rec.mimeType};base64,${rec.base64}`;
        rec.status = "READY";
        saveLocalMedia(rec);
        return sendJson(res, 200, { ok: true });
      }
      if (method === "GET") {
        if (!rec) {
          const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 400 240"><rect width="400" height="240" fill="#e2e8f0"/><text x="200" y="115" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#475569">Previous local session image</text><text x="200" y="138" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#64748b">${trackingId.replace(/[^a-zA-Z0-9_-]/g, "")}</text></svg>`;
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/svg+xml");
          return res.end(fallbackSvg);
        }
        if (rec.mediaType === "VIDEO" && rec.keyframeBase64) {
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/jpeg");
          return res.end(Buffer.from(rec.keyframeBase64, "base64"));
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", rec.mimeType || "image/jpeg");
        return res.end(rec.buffer);
      }
    }

    if (USE_LOCAL_STORE) {
      if (pathname === "/v1/auth/otp/send" && method === "POST") {
        const reqBody = JSON.parse(bodyStr || "{}");
        return sendJson(
          res,
          200,
          envelope(
            {
              sessionToken: `local_sess_${crypto.randomBytes(6).toString("hex")}`,
              expiresInSeconds: 300,
              resendAvailableInSeconds: 30,
              demoOtpHint: "123456",
              phoneNumber: reqBody.phoneNumber,
            },
            "OTP sent (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      if (pathname === "/v1/auth/otp/verify" && method === "POST") {
        // Build a minimal fake JWT so getLocalUserId() can decode "sub" = "cit_local_01" from payload
        const jwtHeader = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
        const jwtPayload = Buffer.from(JSON.stringify({ sub: "cit_local_01", role: "CITIZEN", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
        const localToken = `${jwtHeader}.${jwtPayload}.local_sig`;
        return sendJson(
          res,
          200,
          envelope(
            {
              accessToken: localToken,
              idToken: localToken,
              refreshToken: "local_refresh_token",
              expiresIn: 3600,
              user: { userId: "cit_local_01", role: "CITIZEN", reputationScore: 100 },
            },
            "Citizen authenticated (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      if (pathname === "/v1/auth/officer/login" && method === "POST") {
        const reqBody = JSON.parse(bodyStr || "{}");
        const mail = String(reqBody.email || "").trim().toLowerCase();
        const requestedRole = String(reqBody.role || "").toUpperCase();
        const existingUser = localUsers.get(mail);

        if (requestedRole === "ADMIN" || mail.includes("admin")) {
          if (existingUser && existingUser.password && reqBody.password !== existingUser.password) {
            return sendJson(res, 401, {
              success: false,
              statusCode: 401,
              message: "Invalid admin email or password.",
              data: null,
              error: { errorCode: "UNAUTHORIZED" },
              metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
            });
          }
          return sendJson(
            res,
            200,
            envelope(
              {
                accessToken: "local_officer_token",
                idToken: "local_officer_token",
                refreshToken: "local_refresh_token",
                expiresIn: 3600,
                officer: {
                  officerId: existingUser?.officerId || "off_admin_01",
                  name: existingUser?.name || reqBody.email || "Central Admin",
                  designation: "Central Admin",
                  role: "ADMIN",
                  departmentCode: "RD",
                  officeId: "ALL_HQ",
                  jurisdictionType: "URBAN",
                  districtCode: "ALL",
                },
              },
              "Central Admin authenticated (local mode).",
              pathname,
              correlationId,
              200
            )
          );
        }

        if (!existingUser) {
          return sendJson(res, 401, {
            success: false,
            statusCode: 401,
            message: "Account not registered. Ask Central Admin (for Department Head) or your Department Head (for Lead Officer) to register your email and password.",
            data: null,
            error: { errorCode: "UNAUTHORIZED" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }

        if (existingUser.password && reqBody.password !== existingUser.password) {
          return sendJson(res, 401, {
            success: false,
            statusCode: 401,
            message: "Invalid email or password.",
            data: null,
            error: { errorCode: "UNAUTHORIZED" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }

        const reqDist = String(reqBody.districtCode || "").toUpperCase();
        const reqDept = String(reqBody.departmentCode || "").toUpperCase();
        if (
          (reqDist && existingUser.districtCode && reqDist !== existingUser.districtCode) ||
          (reqDept && existingUser.departmentCode && reqDept !== existingUser.departmentCode) ||
          (requestedRole && existingUser.role && requestedRole !== existingUser.role)
        ) {
          return sendJson(res, 403, {
            success: false,
            statusCode: 403,
            message: `Access denied: this account is registered for ${existingUser.districtCode} • ${existingUser.departmentCode} (${existingUser.role === "FIELD_JE" ? "Lead Officer" : "Department Head"}).`,
            data: null,
            error: { errorCode: "FORBIDDEN" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }

        return sendJson(
          res,
          200,
          envelope(
            {
              accessToken: "local_officer_token",
              idToken: "local_officer_token",
              refreshToken: "local_refresh_token",
              expiresIn: 3600,
              officer: {
                officerId: existingUser.officerId,
                name: existingUser.name,
                designation: existingUser.designation || (existingUser.role === "FIELD_JE" ? "Lead Officer" : "Department Head"),
                role: existingUser.role,
                departmentCode: existingUser.departmentCode,
                officeId: existingUser.officeId,
                jurisdictionType: "URBAN",
                districtCode: existingUser.districtCode,
              },
            },
            "Department officer authenticated (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      if (pathname === "/v1/media/presign-upload" && method === "POST") {
        const reqBody = JSON.parse(bodyStr || "{}");
        const trackingId = `med_loc_${crypto.randomBytes(5).toString("hex")}`;
        localMedia.set(trackingId, {
          trackingId,
          mediaType: reqBody.mediaType || "IMAGE",
          mimeType: reqBody.mimeType || "image/jpeg",
          status: "PENDING_UPLOAD",
          base64: "",
          buffer: Buffer.alloc(0),
          dataUrl: "",
        });
        return sendJson(
          res,
          201,
          envelope(
            {
              trackingId,
              uploadMethod: "PUT",
              presignedUrl: `http://127.0.0.1:${PORT}/local-s3/${trackingId}`,
              expiresInSeconds: 180,
              s3ObjectKey: `raw/${trackingId}`,
            },
            "Presigned upload URL generated (local mode).",
            pathname,
            correlationId,
            201
          )
        );
      }

      const mediaMatch = pathname.match(/^\/v1\/media\/([^/]+)$/);
      if (mediaMatch && method === "GET") {
        const rec = getLocalMedia(decodeURIComponent(mediaMatch[1]));
        if (!rec) {
          return sendJson(res, 404, {
            success: false,
            statusCode: 404,
            message: "Media not found.",
            data: null,
            error: { errorCode: "ISSUE_NOT_FOUND" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        const mediaUrl = `http://127.0.0.1:${PORT}/local-s3/${rec.trackingId}`;
        return sendJson(
          res,
          200,
          envelope(
            {
              trackingId: rec.trackingId,
              status: rec.status,
              mediaType: rec.mediaType,
              processedUrl: mediaUrl,
              thumbnailUrl: mediaUrl,
              keyframeKeys: [rec.trackingId],
            },
            "Media ready for AI analysis.",
            pathname,
            correlationId,
            200
          )
        );
      }

      if (pathname === "/v1/issues/preview-routing" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        const mediaRec = getLocalMedia(payload.mediaTrackingId);
        if (!mediaRec || mediaRec.status !== "READY") {
          return sendJson(res, 400, {
            success: false,
            statusCode: 400,
            message: "Media not uploaded or not ready.",
            data: null,
            error: { errorCode: "MEDIA_STILL_PROCESSING" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }

        const ai = await callRealAiAnalyze(mediaRec, payload, correlationId);
        mediaRec.ai = ai;
        const gis = await callRealGis(
          payload.latitude,
          payload.longitude,
          ai.departmentCode,
          ai.infrastructureAssetHint,
          correlationId
        );
        const fb = !gis?.territoryMatched
          ? await callAiFallbackOffice(payload, ai, ai.departmentCode, correlationId)
          : null;
        mediaRec.fb = fb;
        const routed = await resolveWorkforceOfficeForCoords({
          lat: payload.latitude,
          lng: payload.longitude,
          deptCode: ai.departmentCode,
          severity: ai.severity,
          gis,
          fb,
        });

        return sendJson(
          res,
          200,
          envelope(
            {
              departmentCode: ai.departmentCode,
              departmentName: ai.departmentName,
              subcategory: ai.subcategory,
              severity: ai.severity,
              officeName: routed.matchedOffice
                ? routed.matchedOffice.name
                : gis?.territoryMatched
                ? gis.responsibleOffice.name
                : fb?.officeName || ai.predictedOfficeType,
              officeId: routed.matchedOffice
                ? routed.matchedOffice.officeId
                : gis?.territoryMatched
                ? gis.responsibleOffice.officeId
                : fb?.officeId || "AI_GEO_FALLBACK",
              districtName: routed.districtName || "Local District",
              areaName: routed.areaName,
              hierarchyType: routed.hierarchyType,
              resolutionSource: routed.matchedOffice
                ? "GIS_EXACT"
                : gis?.territoryMatched
                ? gis.resolutionSource
                : "AI_GEO_FALLBACK",
              aiRoutingReasoning: ai.aiRoutingReasoning,
              aiEstimatedHours: ai.aiEstimatedHours,
              confidence: ai.confidence,
              duplicateCandidate: null,
            },
            "Routing preview generated via local AI + GIS.",
            pathname,
            correlationId,
            200
          )
        );
      }

      if (pathname === "/v1/issues" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        const mediaRec = getLocalMedia(payload.mediaTrackingId);
        const ai = mediaRec?.ai || (await callRealAiAnalyze(mediaRec, payload, correlationId));
        const dept = payload.citizenCategoryOverride || ai.departmentCode;
        const gis = await callRealGis(
          payload.latitude,
          payload.longitude,
          dept,
          ai.infrastructureAssetHint,
          correlationId
        );
        const fb = !gis?.territoryMatched
          ? mediaRec?.fb || (await callAiFallbackOffice(payload, ai, dept, correlationId))
          : null;
        const routed = await resolveWorkforceOfficeForCoords({
          lat: payload.latitude,
          lng: payload.longitude,
          deptCode: dept,
          severity: ai.severity,
          gis,
          fb,
        });
        const resolvedDistrictName =
          routed.districtName ||
          payload.districtName ||
          (gis?.territoryMatched ? gis?.district?.name : fb?.districtName) ||
          "Local District";
        const distCode = routed.districtCode || "SAN";
        const offCode = routed.matchedOffice
          ? routed.matchedOffice.officeCode
          : gis?.territoryMatched && gis?.responsibleOffice?.officeCode
          ? gis.responsibleOffice.officeCode
          : fb?.officeCode || "GEN";
        const resolvedOfficeId = routed.matchedOffice
          ? routed.matchedOffice.officeId
          : gis?.territoryMatched
          ? gis.responsibleOffice.officeId
          : fb?.officeId || "AI_GEO_FALLBACK";
        const semanticIssueId = `${distCode}-${offCode}-${dept}-2026-${String(localSeq++).padStart(4, "0")}`;
        const nowIso = new Date().toISOString();
        const deadlineIso = new Date(Date.now() + (ai.aiEstimatedHours || 24) * 3600000).toISOString();
        const mediaUrl = `http://127.0.0.1:${PORT}/local-s3/${mediaRec.trackingId}`;

        const issue = {
          semanticIssueId,
          status: "REPORTED",
          category: ai.departmentName,
          departmentCode: dept,
          subcategory: ai.subcategory,
          severity: ai.severity || "HIGH",
          description: payload.description || "",
          reportedAddress: payload.reportedAddress || routed.areaName || resolvedDistrictName || "Reported Site",
          areaName: routed.areaName,
          latitude: payload.latitude,
          longitude: payload.longitude,
          hierarchyType: routed.hierarchyType,
          districtCode: distCode,
          districtName: resolvedDistrictName,
          responsibleOffice: routed.matchedOffice
            ? routed.matchedOffice.name
            : gis?.territoryMatched
            ? gis.responsibleOffice.name
            : fb?.officeName || ai.predictedOfficeType,
          officeId: resolvedOfficeId,
          resolutionSource: routed.matchedOffice
            ? "GIS_EXACT"
            : gis?.territoryMatched
            ? gis.resolutionSource
            : "AI_GEO_FALLBACK",
          aiConfidenceScore: ai.confidence || 0.9,
          aiEstimatedHours: ai.aiEstimatedHours || 24,
          aiResolutionDeadline: deadlineIso,
          supportCount: 1,
          evidenceCount: 1,
          mergedDuplicatesCount: 0,
          createdByUserId: getLocalUserId(req),
          supporters: [getLocalUserId(req)],
          createdAt: nowIso,
          beforeMedia: { type: mediaRec.mediaType, url: mediaUrl, thumbnail: mediaUrl, trackingId: mediaRec.trackingId },
          evidenceClips: [],
          timeline: [{ status: "REPORTED", actor: "Verified Citizen", timestamp: nowIso }],
        };
        localIssues.set(semanticIssueId, issue);
        saveLocalIssues();

        try {
          await localDeptService.handleIssueReportedEvent({
            semanticIssueId,
            deptCode: dept,
            stateCode: "MH",
            districtCode: distCode,
            subcategory: ai.subcategory,
            severity: ai.severity || "HIGH",
            status: "REPORTED",
            reportedAddress: issue.reportedAddress,
            areaName: routed.areaName,
            latitude: payload.latitude,
            longitude: payload.longitude,
            officeIdHint: routed.matchedOffice ? routed.matchedOffice.officeId : undefined,
            reportedAt: nowIso,
            slaDeadlineEpoch: Math.floor(Date.parse(deadlineIso) / 1000),
          });
        } catch {
          // Non-fatal if dept doesn't match canonical
        }

        return sendJson(res, 201, envelope(issue, "Civic issue registered (local mode).", pathname, correlationId, 201));
      }

      if (pathname === "/v1/issues/verify-photo" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        if (!payload.mediaTrackingId) {
          return sendJson(res, 400, {
            success: false,
            statusCode: 400,
            message: "mediaTrackingId is required.",
            data: null,
            error: { errorCode: "VALIDATION_ERROR" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        return sendJson(
          res,
          200,
          envelope({ isCivicIssue: true, confidence: 0.95 }, "Photo verified as civic issue (local mode).", pathname, correlationId, 200)
        );
      }

      if (pathname === "/v1/issues/my" && method === "GET") {
        const uid = getLocalUserId(req);
        const items = Array.from(localIssues.values())
          .map((i) => {
            const supporters = Array.isArray(i.supporters) ? i.supporters : [];
            const isReported = i.createdByUserId === uid;
            const isSupported = supporters.includes(uid);
            return {
              ...i,
              isReportedByMe: isReported,
              hasCurrentUserSupported: isSupported,
            };
          })
          .filter((i) => i.isReportedByMe || i.hasCurrentUserSupported)
          .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
        return sendJson(res, 200, envelope(items, "User reported & supported issues fetched (local mode).", pathname, correlationId, 200));
      }

      const supportMatch = pathname.match(/^\/v1\/issues\/([^/]+)\/support$/);
      if (supportMatch && method === "POST") {
        const semanticId = decodeURIComponent(supportMatch[1]);
        const issue = localIssues.get(semanticId);
        if (!issue) {
          return sendJson(res, 404, {
            success: false,
            statusCode: 404,
            message: "Issue not found.",
            data: null,
            error: { errorCode: "ISSUE_NOT_FOUND" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        const uid = getLocalUserId(req);
        if (!Array.isArray(issue.supporters)) issue.supporters = [];
        if (issue.supporters.includes(uid)) {
          return sendJson(res, 409, {
            success: false,
            statusCode: 409,
            message: "You are already supporting this issue.",
            data: null,
            error: { errorCode: "DUPLICATE_SUPPORT_BLOCKED" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        issue.supporters.push(uid);
        issue.supportCount = Number(issue.supportCount || 1) + 1;
        if (issue.supportCount >= 50) issue.severity = "CRITICAL";
        saveLocalIssues();
        return sendJson(
          res,
          200,
          envelope(
            {
              semanticIssueId: semanticId,
              updatedSupportCount: issue.supportCount,
              isPriorityBumped: issue.severity === "CRITICAL",
            },
            "Issue supported (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      const getIssueMatch = pathname.match(/^\/v1\/issues\/([^/]+)$/);
      if (getIssueMatch && method === "GET") {
        const issue = localIssues.get(decodeURIComponent(getIssueMatch[1]));
        if (!issue) {
          return sendJson(res, 404, {
            success: false,
            statusCode: 404,
            message: "Issue not found.",
            data: null,
            error: { errorCode: "ISSUE_NOT_FOUND" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        return sendJson(res, 200, envelope(issue, "Issue fetched.", pathname, correlationId, 200));
      }

      if (pathname === "/v1/public/map/pins" && method === "GET") {
        const cat = url.searchParams.get("category");
        const features = Array.from(localIssues.values())
          .filter((i) => i.status !== "CLOSED" && i.status !== "DISCARDED")
          .filter((i) => !cat || cat === "ALL" || i.departmentCode === cat)
          .map((i) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [i.longitude, i.latitude] },
            properties: {
              cluster: false,
              semanticIssueId: i.semanticIssueId,
              status: i.status,
              departmentCode: i.departmentCode,
              category: i.category,
              subcategory: i.subcategory,
              severity: i.severity,
              reportedAddress: i.reportedAddress,
              responsibleOffice: i.responsibleOffice,
              hierarchyType: i.hierarchyType,
              supportCount: i.supportCount,
              evidenceCount: i.evidenceCount,
              aiEstimatedHours: i.aiEstimatedHours,
              aiResolutionDeadline: i.aiResolutionDeadline,
              createdAt: i.createdAt,
              thumbnailUrl: i.beforeMedia.thumbnail,
              redFlagBadge: false,
              flashingRed: false,
            },
          }));
        return sendJson(
          res,
          200,
          envelope({ type: "FeatureCollection", features }, "Active map pins fetched.", pathname, correlationId, 200)
        );
      }

      if (pathname === "/v1/public/scoreboard" && method === "GET") {
        const items = Array.from(localIssues.values());
        return sendJson(
          res,
          200,
          envelope(
            {
              districtCode: url.searchParams.get("districtCode") || "MUM",
              districtName: "Local Testing View",
              totalReported: items.length,
              totalResolved: items.filter((i) => i.status === "CLOSED").length,
              overallSlaCompliancePercent: 100,
              departmentScorecard: [],
              representativeLeaderboard: [],
              recentSocialEscalations: [],
              heatmapPoints: items.map((i) => ({ lat: i.latitude, lng: i.longitude, weight: 1 })),
            },
            "Scoreboard fetched (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      // Sprint 2: Workforce, Admin & Voting local routes
      if (pathname === "/v1/workforce/inbox" && method === "GET") {
        const items = Array.from(localIssues.values())
          .filter((i) => i.status !== "DISCARDED")
          .map((i) => ({
            semanticIssueId: i.semanticIssueId,
            status: i.status,
            departmentCode: i.departmentCode,
            category: i.category,
            subcategory: i.subcategory,
            severity: i.severity,
            reportedAddress: i.reportedAddress,
            latitude: i.latitude,
            longitude: i.longitude,
            responsibleOffice: i.responsibleOffice,
            officeName: i.responsibleOffice,
            officeId: i.officeId,
            districtName: i.districtName,
            hierarchyType: i.hierarchyType,
            description: i.description,
            supportCount: i.supportCount,
            evidenceCount: i.evidenceCount,
            aiEstimatedHours: i.aiEstimatedHours,
            aiResolutionDeadline: i.aiResolutionDeadline,
            createdAt: i.createdAt,
            viewedAt: i.viewedAt || null,
            delegatedToName: i.delegatedToName,
            beforeMedia: i.beforeMedia,
            timeline: i.timeline || [],
            redFlag: i.redFlag || null,
            thumbnailUrl: i.beforeMedia?.thumbnail || "",
          }));
        return sendJson(
          res,
          200,
          envelope(
            {
              items,
              analytics: {
                activeTickets: items.filter((x) => x.status !== "CLOSED").length,
                resolvedThisWeek: items.filter((x) => x.status === "CLOSED").length,
                aiSlaCompliancePercent: 92,
                avgFixHours: 18,
                avgAiEstimatedHours: 24,
                breachRiskCount: items.filter((x) => x.status === "REPORTED" || x.status === "REOPENED").length,
                unviewedWarningCount: items.filter((x) => !x.viewedAt).length,
                weeklyTrend: [
                  { day: "Mon", resolved: 2, breached: 0 },
                  { day: "Tue", resolved: 3, breached: 0 },
                  { day: "Wed", resolved: 1, breached: 1 },
                  { day: "Thu", resolved: 4, breached: 0 },
                  { day: "Today", resolved: items.filter((x) => x.status === "CLOSED").length, breached: 0 },
                ],
                jeLeaderboard: [
                  { officerId: "off_local_je_01", name: "JE Santosh Jadhav", wardOrBlock: "Local Ward", slaPercent: 94, avgHours: 16, resolvedCount: 4 },
                  { officerId: "off_local_je_02", name: "JE Priya Deshmukh", wardOrBlock: "Local Block", slaPercent: 89, avgHours: 20, resolvedCount: 2 },
                ],
                hotspots: [],
              },
            },
            "Workforce inbox loaded (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      if (pathname === "/v1/workforce/team" && method === "GET") {
        const reqDept = (url.searchParams.get("departmentCode") || "").toUpperCase();
        const reqDist = (url.searchParams.get("districtCode") || "").toUpperCase();
        const customLeads = Array.from(localUsers.values())
          .filter((u) => u.role === "FIELD_JE")
          .filter((u) => !reqDept || (u.departmentCode || "").toUpperCase() === reqDept)
          .filter((u) => !reqDist || reqDist === "ALL" || (u.districtCode || "").toUpperCase() === reqDist)
          .map((u) => ({
            officerId: u.officerId,
            name: u.name,
            email: u.email,
            designation: u.designation || "Lead Officer",
            role: u.role,
            departmentCode: u.departmentCode,
            districtCode: u.districtCode,
            officeId: u.officeId,
            activeTasksCount: Array.from(localIssues.values()).filter(
              (i) => i.delegatedToName === u.name && i.status !== "CLOSED" && i.status !== "DISCARDED"
            ).length,
          }));
        return sendJson(
          res,
          200,
          envelope(
            customLeads,
            "Team roster loaded (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      if (pathname === "/v1/workforce/team" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        const email = String(payload.email || "").trim().toLowerCase();
        if (!email || !payload.name || !payload.password) {
          return sendJson(res, 400, {
            success: false,
            statusCode: 400,
            message: "Name, email, and password are required.",
            data: null,
            error: { errorCode: "VALIDATION_ERROR" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        const distCode = String(payload.districtCode || "SAN").toUpperCase();
        const deptCode = String(payload.departmentCode || "RD").toUpperCase();
        const officer = {
          officerId: `off_lead_${crypto.randomBytes(4).toString("hex")}`,
          name: String(payload.name).trim(),
          email,
          password: String(payload.password),
          designation: String(payload.designation || "Field Lead Officer").trim(),
          role: "FIELD_JE",
          departmentCode: deptCode,
          districtCode: distCode,
          officeId: `${distCode}_HQ`,
          activeTasksCount: 0,
        };
        localUsers.set(email, officer);
        saveLocalUsers();
        return sendJson(res, 201, envelope(officer, "Lead officer account created.", pathname, correlationId, 201));
      }

      const wfViewMatch = pathname.match(/^\/v1\/workforce\/issues\/([^/]+)\/view$/);
      if (wfViewMatch && method === "POST") {
        const issue = localIssues.get(decodeURIComponent(wfViewMatch[1]));
        if (issue && !issue.viewedAt) {
          issue.viewedAt = new Date().toISOString();
          saveLocalIssues();
        }
        return sendJson(
          res,
          200,
          envelope({ viewedAt: issue?.viewedAt || new Date().toISOString() }, "Marked viewed.", pathname, correlationId, 200)
        );
      }

      const wfProgressMatch = pathname.match(/^\/v1\/workforce\/issues\/([^/]+)\/progress$/);
      if (wfProgressMatch && method === "POST") {
        const issue = localIssues.get(decodeURIComponent(wfProgressMatch[1]));
        if (!issue) {
          return sendJson(res, 404, { success: false, statusCode: 404, message: "Issue not found.", data: null, error: { errorCode: "ISSUE_NOT_FOUND" }, metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" } });
        }
        const payload = JSON.parse(bodyStr || "{}");
        const nextStatus = payload.status || issue.status;
        issue.status = nextStatus;
        issue.timeline.push({
          status: nextStatus,
          actor: payload.actorName || issue.delegatedToName || "Lead Officer",
          note: payload.note || `Status updated to ${nextStatus}`,
          timestamp: new Date().toISOString(),
        });
        saveLocalIssues();
        return sendJson(
          res,
          200,
          envelope({ semanticIssueId: issue.semanticIssueId, status: issue.status, timeline: issue.timeline }, "Progress update posted.", pathname, correlationId, 200)
        );
      }

      if (pathname === "/v1/workforce/delegate" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        const issue = localIssues.get(payload.semanticIssueId);
        if (!issue) {
          return sendJson(res, 404, { success: false, statusCode: 404, message: "Issue not found.", data: null, error: { errorCode: "ISSUE_NOT_FOUND" }, metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" } });
        }
        issue.status = "WORK_ASSIGNED";
        issue.delegatedToName = payload.assigneeOfficerId || "Field Junior Engineer";
        issue.timeline.push({
          status: "WORK_ASSIGNED",
          actor: "Department Head",
          note: `${payload.internalDirective || "Delegated for field action."} (Assigned to: ${issue.delegatedToName})`,
          timestamp: new Date().toISOString(),
        });
        saveLocalIssues();
        return sendJson(res, 200, envelope({ semanticIssueId: issue.semanticIssueId, status: issue.status, delegatedToName: issue.delegatedToName }, "Work order delegated.", pathname, correlationId, 200));
      }

      if (pathname === "/v1/workforce/red-flag" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        const issue = localIssues.get(payload.semanticIssueId);
        if (!issue) {
          return sendJson(res, 404, { success: false, statusCode: 404, message: "Issue not found.", data: null, error: { errorCode: "ISSUE_NOT_FOUND" }, metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" } });
        }
        const dist = haversineMeters(issue.latitude, issue.longitude, Number(payload.officerLatitude || issue.latitude), Number(payload.officerLongitude || issue.longitude));
        const proofUrl = payload.onSiteProofMediaTrackingId ? `http://127.0.0.1:${PORT}/local-s3/${payload.onSiteProofMediaTrackingId}` : "";
        issue.status = "RED_FLAGGED";
        issue.redFlag = {
          reasonCode: payload.reasonCode || "NO_ISSUE_ON_SITE",
          explanation: payload.explanation || "Flagged during on-site inspection.",
          flaggedByOfficerName: "Field Officer",
          flaggedAt: new Date().toISOString(),
          onSiteProofUrl: proofUrl,
          officerLatitude: Number(payload.officerLatitude || issue.latitude),
          officerLongitude: Number(payload.officerLongitude || issue.longitude),
          geofenceDistanceMeters: Math.round(dist * 10) / 10,
        };
        issue.timeline.push({ status: "RED_FLAGGED", actor: "Department Officer", note: issue.redFlag.explanation, timestamp: new Date().toISOString() });
        return sendJson(res, 200, envelope({ semanticIssueId: issue.semanticIssueId, status: issue.status }, "Issue red-flagged.", pathname, correlationId, 200));
      }

      if (pathname === "/v1/workforce/resolve" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        const issue = localIssues.get(payload.semanticIssueId);
        if (!issue) {
          return sendJson(res, 404, { success: false, statusCode: 404, message: "Issue not found.", data: null, error: { errorCode: "ISSUE_NOT_FOUND" }, metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" } });
        }
        const dist = haversineMeters(issue.latitude, issue.longitude, Number(payload.officerLatitude ?? issue.latitude), Number(payload.officerLongitude ?? issue.longitude));
        if (dist > 30) {
          return sendJson(res, 403, {
            success: false,
            statusCode: 403,
            message: `Geofence check failed: you are ${Math.round(dist)}m away (must be <= 30m).`,
            data: null,
            error: { errorCode: "GEOFENCE_DISTANCE_EXCEEDED" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        const afterUrl = payload.mediaTrackingId ? `http://127.0.0.1:${PORT}/local-s3/${payload.mediaTrackingId}` : issue.beforeMedia.url;
        issue.status = "PENDING_CITIZEN_VOTE";
        issue.afterMedia = {
          type: "IMAGE",
          url: afterUrl,
          thumbnail: afterUrl,
          submittedBy: issue.delegatedToName || "Department Engineer",
          submittedAt: new Date().toISOString(),
          geofenceDistanceMeters: Math.round(dist * 10) / 10,
          resolutionNotes: payload.resolutionNotes || "Repair completed.",
        };
        issue.voting = {
          votingDeadline: new Date(Date.now() + 48 * 3600000).toISOString(),
          totalVotesCast: 0,
          votesYes: 0,
          votesNo: 0,
          currentApprovalRate: 0,
        };
        localVotes.delete(issue.semanticIssueId);
        issue.timeline.push({ status: "PENDING_CITIZEN_VOTE", actor: issue.delegatedToName || "Department Engineer", note: payload.resolutionNotes, timestamp: new Date().toISOString() });
        saveLocalIssues();
        return sendJson(res, 200, envelope({ semanticIssueId: issue.semanticIssueId, status: issue.status, geofenceDistanceMeters: Math.round(dist * 10) / 10 }, "Resolution submitted for citizen vote.", pathname, correlationId, 200));
      }

      if (pathname === "/v1/admin/fraud-queue" && method === "GET") {
        const queue = Array.from(localIssues.values())
          .filter((i) => i.status === "RED_FLAGGED" && i.redFlag)
          .map((i) => ({
            semanticIssueId: i.semanticIssueId,
            departmentCode: i.departmentCode,
            category: i.category,
            districtName: i.districtName || "Unknown District",
            responsibleOffice: i.responsibleOffice || "",
            reportedAddress: i.reportedAddress,
            latitude: i.latitude,
            longitude: i.longitude,
            reporterCredibilityScore: 95,
            reporterMaskedId: "CIT-LOCAL",
            evidenceCount: i.evidenceCount,
            citizenMedia: i.beforeMedia,
            officerName: i.redFlag.flaggedByOfficerName,
            officerDesignation: "Field Officer",
            reasonCode: i.redFlag.reasonCode,
            explanation: i.redFlag.explanation,
            onSiteProofUrl: i.redFlag.onSiteProofUrl,
            officerLatitude: i.redFlag.officerLatitude,
            officerLongitude: i.redFlag.officerLongitude,
            geofenceDistanceMeters: i.redFlag.geofenceDistanceMeters,
            flaggedAt: i.redFlag.flaggedAt,
          }));
        return sendJson(res, 200, envelope({ queue, killSwitch: localKillSwitch, directory: [], slaBenchmarks: [] }, "Admin fraud queue loaded.", pathname, correlationId, 200));
      }

      const discardMatch = pathname.match(/^\/v1\/admin\/fraud-queue\/([^/]+)\/discard$/);
      if (discardMatch && method === "POST") {
        const issue = localIssues.get(decodeURIComponent(discardMatch[1]));
        if (issue) {
          issue.status = "DISCARDED";
          issue.timeline.push({ status: "DISCARDED", actor: "Platform Admin", timestamp: new Date().toISOString() });
        }
        return sendJson(res, 200, envelope({ semanticIssueId: issue?.semanticIssueId, status: "DISCARDED" }, "Issue discarded.", pathname, correlationId, 200));
      }

      const dismissMatch = pathname.match(/^\/v1\/admin\/fraud-queue\/([^/]+)\/dismiss$/);
      if (dismissMatch && method === "POST") {
        const issue = localIssues.get(decodeURIComponent(dismissMatch[1]));
        if (issue) {
          issue.status = "REOPENED";
          issue.redFlag = null;
          issue.timeline.push({ status: "REOPENED", actor: "Platform Admin (Flag Rejected — Returned to Department)", timestamp: new Date().toISOString() });
        }
        return sendJson(res, 200, envelope({ semanticIssueId: issue?.semanticIssueId, status: "REOPENED" }, "Red flag dismissed.", pathname, correlationId, 200));
      }

      if (pathname === "/v1/admin/department-heads" && method === "GET") {
        const heads = Array.from(localUsers.values())
          .filter((u) => u.role === "DEPT_HEAD")
          .map((u) => ({
            officerId: u.officerId,
            name: u.name,
            email: u.email,
            designation: u.designation,
            role: u.role,
            departmentCode: u.departmentCode,
            districtCode: u.districtCode,
            officeId: u.officeId,
            createdAt: u.createdAt || new Date().toISOString(),
          }));
        return sendJson(res, 200, envelope(heads, "Department heads loaded (local mode).", pathname, correlationId, 200));
      }

      if (pathname === "/v1/admin/department-heads" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        const email = String(payload.email || "").trim().toLowerCase();
        if (!email || !payload.name || !payload.password) {
          return sendJson(res, 400, {
            success: false,
            statusCode: 400,
            message: "Name, email, and password are required.",
            data: null,
            error: { errorCode: "VALIDATION_ERROR" },
            metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
          });
        }
        const distCode = String(payload.districtCode || "SAN").toUpperCase();
        const deptCode = String(payload.departmentCode || "RD").toUpperCase();
        const head = {
          officerId: `off_head_${crypto.randomBytes(4).toString("hex")}`,
          name: String(payload.name).trim(),
          email,
          password: String(payload.password),
          designation: String(payload.designation || "Department Head").trim(),
          role: "DEPT_HEAD",
          departmentCode: deptCode,
          districtCode: distCode,
          officeId: `${distCode}_HQ`,
          createdAt: new Date().toISOString(),
        };
        localUsers.set(email, head);
        saveLocalUsers();
        return sendJson(res, 201, envelope(head, "Department Head account registered.", pathname, correlationId, 201));
      }

      if (pathname === "/v1/admin/social-escalation/kill-switch" && method === "POST") {
        const payload = JSON.parse(bodyStr || "{}");
        localKillSwitch = {
          ...localKillSwitch,
          paused: payload.action === "PAUSE",
          reason: payload.reason || localKillSwitch.reason,
          updatedAt: new Date().toISOString(),
          updatedBy: "Platform Admin",
        };
        return sendJson(res, 200, envelope(localKillSwitch, "Kill switch updated.", pathname, correlationId, 200));
      }

      const ballotMatch = pathname.match(/^\/v1\/voting\/([^/]+)\/ballot$/);
      if (ballotMatch && method === "GET") {
        const semanticId = decodeURIComponent(ballotMatch[1]);
        const issue = localIssues.get(semanticId);
        if (!issue) {
          return sendJson(res, 404, { success: false, statusCode: 404, message: "Ballot not found.", data: null, error: { errorCode: "ISSUE_NOT_FOUND" }, metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" } });
        }
        const votesMap = localVotes.get(semanticId) || new Map();
        const votes = Array.from(votesMap.values());
        const yesVotes = votes.filter((v) => v === "YES_FIXED").length;
        const noVotes = votes.filter((v) => v === "STILL_BROKEN").length;
        const totalVotes = yesVotes + noVotes;
        const approvalRate = totalVotes > 0 ? Math.round((yesVotes / totalVotes) * 1000) / 10 : 0;
        const uid = getLocalUserId(req);
        const userChoice = votesMap.get(uid);
        return sendJson(
          res,
          200,
          envelope(
            {
              semanticIssueId: issue.semanticIssueId,
              location: issue.reportedAddress,
              category: issue.departmentCode,
              departmentName: issue.category,
              responsibleOffice: issue.responsibleOffice,
              votingActive: issue.status === "PENDING_CITIZEN_VOTE",
              remainingSeconds: issue.status === "PENDING_CITIZEN_VOTE" ? 48 * 3600 : 0,
              beforeVisual: { mediaType: issue.beforeMedia.type, url: issue.beforeMedia.url, thumbnail: issue.beforeMedia.thumbnail },
              afterVisual: {
                mediaType: issue.afterMedia?.type || issue.beforeMedia.type,
                url: issue.afterMedia?.url || issue.beforeMedia.url,
                thumbnail: issue.afterMedia?.thumbnail || issue.beforeMedia.thumbnail,
                submittedBy: issue.afterMedia?.submittedBy || "Department Engineer",
                geofenceDistanceMeters: issue.afterMedia?.geofenceDistanceMeters ?? 0,
                resolutionNotes: issue.afterMedia?.resolutionNotes,
              },
              tally: { yesVotes, noVotes, totalVotes, approvalRate },
              hasCurrentUserVoted: Boolean(userChoice),
              userVoteChoice: userChoice,
            },
            "Voting ballot fetched (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }

      const voteMatch = pathname.match(/^\/v1\/voting\/([^/]+)\/vote$/);
      if (voteMatch && method === "POST") {
        const semanticId = decodeURIComponent(voteMatch[1]);
        const issue = localIssues.get(semanticId);
        if (!issue) {
          return sendJson(res, 404, { success: false, statusCode: 404, message: "Issue not found.", data: null, error: { errorCode: "ISSUE_NOT_FOUND" }, metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" } });
        }
        const payload = JSON.parse(bodyStr || "{}");
        if (!localVotes.has(semanticId)) localVotes.set(semanticId, new Map());
        const votesMap = localVotes.get(semanticId);
        const uid = getLocalUserId(req);
        if (votesMap.has(uid)) {
          return sendJson(res, 409, { success: false, statusCode: 409, message: "You have already voted on this issue.", data: null, error: { errorCode: "DUPLICATE_VOTE" }, metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" } });
        }
        votesMap.set(uid, payload.vote === "STILL_BROKEN" ? "STILL_BROKEN" : "YES_FIXED");
        const votes = Array.from(votesMap.values());
        const yesVotes = votes.filter((v) => v === "YES_FIXED").length;
        const noVotes = votes.filter((v) => v === "STILL_BROKEN").length;
        const total = yesVotes + noVotes;
        const approvalRate = total > 0 ? Math.round((yesVotes / total) * 1000) / 10 : 0;
        if (issue.voting) {
          issue.voting.totalVotesCast = total;
          issue.voting.votesYes = yesVotes;
          issue.voting.votesNo = noVotes;
          issue.voting.currentApprovalRate = approvalRate;
        }
        if (total >= 1) {
          const nowIso = new Date().toISOString();
          if (approvalRate > 30) {
            issue.status = "CLOSED";
            issue.timeline = [
              ...(issue.timeline || []),
              { status: "CLOSED", actor: `Citizen Verification (${approvalRate}% Approved)`, timestamp: nowIso },
            ];
          } else {
            issue.status = "REOPENED";
            issue.timeline = [
              ...(issue.timeline || []),
              { status: "REOPENED", actor: `Citizen Verification (${approvalRate}% — Reopened)`, timestamp: nowIso },
            ];
          }
          saveLocalIssues();
        }
        return sendJson(
          res,
          200,
          envelope(
            {
              semanticIssueId: semanticId,
              receiptHash: crypto.createHash("sha256").update(`${semanticId}:${uid}`).digest("hex").slice(0, 16),
              currentTally: { yesVotes, noVotes, approvalRate },
            },
            "Vote recorded (local mode).",
            pathname,
            correlationId,
            200
          )
        );
      }
    }

    if ((pathname.startsWith("/v1/ai/") || pathname.startsWith("/internal/v1/ai/")) && method === "POST") {
      try {
        const aiPath = pathname.startsWith("/internal/v1/ai/")
          ? pathname
          : pathname;
        const aiResp = await fetch(`${process.env.AI_GATEWAY_LOCAL_URL}${aiPath}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Correlation-ID": correlationId },
          body: bodyStr || "{}",
        });
        const aiJson = await aiResp.json();
        return sendJson(res, aiResp.status, aiJson);
      } catch (aiNetErr) {
        return sendJson(
          res,
          200,
          envelope(
            {
              isCivicIssue: true,
              reason: "Local AI offline — allowing capture",
              detectedLabel: "Outdoor Scene",
              landmarksAligned: true,
              alignmentScore: 85,
              guidanceText: "Ready to capture",
            },
            "Local AI pre-check fallback.",
            pathname,
            correlationId,
            200
          )
        );
      }
    }

    if (USE_LOCAL_STORE && pathname === "/v1/auth/dept/send-otp" && method === "POST") {
      const reqBody = JSON.parse(bodyStr || "{}");
      const email = String(reqBody.email || "").trim().toLowerCase();
      const portal = String(reqBody.portal || "DEPT").toUpperCase() === "ADMIN" ? "ADMIN" : "DEPT";
      const domain = email.split("@")[1] || "";
      const allowed = wfState.allowedDomains.some((d) => domain === d || domain.endsWith(`.${d}`));
      if (!email || !domain || !allowed) {
        return sendJson(res, 400, {
          success: false,
          statusCode: 400,
          message: `Email domain is not in the authorized allowlist (${wfState.allowedDomains.join(", ")}).`,
          data: null,
          error: { errorCode: "VALIDATION_ERROR", details: `Use an official .gov.in, .nic.in, or nhai.org email.` },
          metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
        });
      }
      const sessionToken = `sess_dept_otp_${crypto.randomBytes(6).toString("hex")}`;
      localDeptOtpSessions.set(sessionToken, { email, portal, expiresAt: Date.now() + 300_000 });
      const parts = email.split("@");
      const maskedEmail = `${parts[0][0]}***@${parts[1]}`;
      return sendJson(
        res,
        200,
        envelope(
          {
            sessionToken,
            expiresInSec: 300,
            maskedEmail,
            demoMode: true,
            demoOtpHint: "482910",
          },
          "Department OTP sent (local mode).",
          pathname,
          correlationId,
          200
        )
      );
    }

    if (USE_LOCAL_STORE && pathname === "/v1/auth/dept/verify-otp" && method === "POST") {
      const reqBody = JSON.parse(bodyStr || "{}");
      const email = String(reqBody.email || "").trim().toLowerCase();
      const otp = String(reqBody.otp || "").trim();
      const sessionToken = String(reqBody.sessionToken || "").trim();
      const sess = localDeptOtpSessions.get(sessionToken);
      if (!sess || sess.email !== email || sess.expiresAt < Date.now()) {
        return sendJson(res, 401, {
          success: false,
          statusCode: 401,
          message: "OTP session expired or invalid.",
          data: null,
          error: { errorCode: "UNAUTHORIZED", details: "Please click Send OTP again." },
          metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
        });
      }
      if (otp !== "482910" && otp !== "123456") {
        return sendJson(res, 401, {
          success: false,
          statusCode: 401,
          message: "Invalid OTP code entered (demo OTP: 482910).",
          data: null,
          error: { errorCode: "UNAUTHORIZED", details: "Use demo OTP 482910." },
          metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
        });
      }
      localDeptOtpSessions.delete(sessionToken);

      const matchedDept = wfState.departments.find((d) => (d.headEmail || "").toLowerCase() === email);
      const isAdmin = sess.portal === "ADMIN" || email.startsWith("admin@") || email.includes(".admin@");
      const role = isAdmin ? "ADMIN" : "DEPT_HEAD";
      const deptCode = isAdmin ? "ALL" : (matchedDept?.deptCode || "RD");
      const districtCode = isAdmin ? "ALL" : (matchedDept?.districtCode || "SAN");
      const officeId = isAdmin ? "ALL_OFFICES" : `${deptCode}_${districtCode}_HQ`;
      const fullName = isAdmin
        ? "State Governance Admin"
        : matchedDept?.headName || email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      const userId = `usr_${crypto.createHash("sha256").update(email).digest("hex").slice(0, 10)}`;
      const claims = { userId, sub: userId, role, deptCode, districtCode, officeId, email, name: fullName };
      const hdr = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
      const bodyB64 = Buffer.from(JSON.stringify({ ...claims, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 43200 })).toString("base64url");
      const accessToken = `${hdr}.${bodyB64}.local_dept_sig`;

      return sendJson(
        res,
        200,
        envelope(
          {
            accessToken,
            expiresInSec: 43200,
            user: {
              userId,
              fullName,
              name: fullName,
              email,
              role,
              deptCode,
              deptName: matchedDept?.deptName,
              districtCode,
              districtName: matchedDept?.districtName || (districtCode === "SAN" ? "Sangli" : districtCode),
              stateCode: "MH",
              stateName: "Maharashtra",
              officeId,
              designation: isAdmin ? "State Super Admin" : (matchedDept?.headDesignation || "Department Head"),
            },
          },
          "Department authentication successful (local mode).",
          pathname,
          correlationId,
          200
        )
      );
    }

    if (USE_LOCAL_STORE && (pathname.startsWith("/v1/office/") || pathname.startsWith("/v1/je/"))) {
      const authHeader = String(req.headers?.authorization || "");
      let claims = null;
      if (authHeader.startsWith("Bearer ")) {
        const parts = authHeader.slice(7).trim().split(".");
        if (parts.length >= 2) {
          try {
            claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
          } catch {
            claims = null;
          }
        }
      }
      const isJePath = pathname.startsWith("/v1/je/");
      const devOfficeId = String(req.headers?.["x-dev-office-id"] || "").trim() || "RD_SAN_MIR";
      const devEmpId = String(req.headers?.["x-dev-employee-id"] || "").trim() || "MH-SAN-JE-042";
      const expectedRole = isJePath ? "FIELD_JE" : "OFFICE_HEAD";
      if (!claims?.userId || (claims.role !== expectedRole && !claims.role.includes("CITIZEN"))) {
        const parts = devOfficeId.split("_");
        const deptCode = parts[0] || "RD";
        const districtCode = parts[1] || "SAN";
        if (isJePath) {
          claims = {
            userId: devEmpId,
            employeeId: devEmpId,
            role: "FIELD_JE",
            deptCode,
            districtCode,
            officeId: devOfficeId,
          };
        } else {
          claims = {
            userId: `off_${devOfficeId.toLowerCase()}`,
            role: "OFFICE_HEAD",
            deptCode,
            districtCode,
            officeId: devOfficeId,
          };
        }
      }
      const result = await localWorkforceOpsHandler(toApiGwEvent(req, url, bodyStr, claims));
      return sendLambdaResponse(res, result);
    }

    if (USE_LOCAL_STORE && (pathname.startsWith("/v1/admin/") || pathname.startsWith("/v1/dept/"))) {
      const authHeader = String(req.headers?.authorization || "");
      let claims = null;
      if (authHeader.startsWith("Bearer ")) {
        const parts = authHeader.slice(7).trim().split(".");
        if (parts.length >= 2) {
          try {
            claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
          } catch {
            claims = null;
          }
        }
      }
      if (!claims?.userId || !claims?.role) {
        return sendJson(res, 401, {
          success: false,
          statusCode: 401,
          message: "Unauthorized",
          data: null,
          error: { errorCode: "UNAUTHORIZED", details: "Sign in through the portal login first." },
          metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
        });
      }
      const result = await localWorkforceHandler(toApiGwEvent(req, url, bodyStr, claims));
      return sendLambdaResponse(res, result);
    }

    // AWS-backed Lambda mode (when AWS credentials are present)
    if (pathname.startsWith("/v1/auth/")) {
      const result = await authHandler(toApiGwEvent(req, url, bodyStr));
      return sendLambdaResponse(res, result);
    }

    if (pathname === "/v1/public/map/pins" || pathname === "/v1/public/scoreboard") {
      const result = await analyticsHandler(toApiGwEvent(req, url, bodyStr));
      return sendLambdaResponse(res, result);
    }

    const needsAuth =
      pathname.startsWith("/v1/media/") ||
      pathname === "/v1/issues/my" ||
      (pathname.startsWith("/v1/issues") && !(method === "GET" && /^\/v1\/issues\/[^/]+$/.test(pathname)));

    let authContext = undefined;
    if (needsAuth) {
      const authResult = await authorizerHandler({
        headers: req.headers,
        rawPath: pathname,
        requestContext: { http: { method, path: pathname } },
      });
      if (!authResult?.isAuthorized) {
        return sendJson(res, 401, {
          success: false,
          statusCode: 401,
          message: "Unauthorized",
          data: null,
          error: { errorCode: "UNAUTHORIZED", details: "Invalid or missing Bearer token." },
          metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
        });
      }
      authContext = authResult.context;
    }

    if (pathname.startsWith("/v1/media/")) {
      const result = await mediaHandler(toApiGwEvent(req, url, bodyStr, authContext));
      return sendLambdaResponse(res, result);
    }

    if (pathname.startsWith("/v1/issues")) {
      const result = await issueHandler(toApiGwEvent(req, url, bodyStr, authContext));
      return sendLambdaResponse(res, result);
    }

    return sendJson(res, 501, {
      success: false,
      statusCode: 501,
      message: `Route ${method} ${pathname} is not implemented yet.`,
      data: null,
      error: { errorCode: "NOT_IMPLEMENTED", details: "Service not yet implemented." },
      metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
    });
  } catch (err) {
    const statusCode = err?.statusCode || 500;
    return sendJson(res, statusCode, {
      success: false,
      statusCode,
      message: err instanceof Error ? err.message : "Local API gateway error.",
      data: null,
      error: { errorCode: err?.errorCode || "INTERNAL_ERROR", details: err instanceof Error ? err.message : String(err) },
      metadata: { timestamp: new Date().toISOString(), correlationId, path: pathname, version: "v1" },
    });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(
    `JanSetu local API gateway listening on http://127.0.0.1:${PORT} (mode=${USE_LOCAL_STORE ? "local-hybrid" : "aws"})`
  );
});
