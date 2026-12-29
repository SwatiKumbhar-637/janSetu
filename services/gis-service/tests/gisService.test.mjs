import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { GeoJsonSpatialRepoImpl } = require("../dist/repository/impl/GeoJsonSpatialRepoImpl.js");
const { TurfGisServiceImpl } = require("../dist/service/impl/TurfGisServiceImpl.js");

test("polygon lookup resolves bundled Mumbai Ward K-West cleanly", async () => {
  const repo = new GeoJsonSpatialRepoImpl({ ddb: null, s3: null });
  const svc = new TurfGisServiceImpl(repo, async () => "");

  const res = await svc.resolveCoordinates(19.1198, 72.8465, "RD");
  assert.equal(res.territoryMatched, true);
  assert.equal(res.hierarchyType, "URBAN");
  assert.equal(res.responsibleOffice?.officeCode, "KW");
});

test("village lookup matches DynamoDB Offices.villagesOrCitiesCovered without bbox", async () => {
  const baseRepo = new GeoJsonSpatialRepoImpl({ ddb: null, s3: null });
  const mockRepo = {
    findUrbanWard: (lng, lat) => baseRepo.findUrbanWard(lng, lat),
    findRuralBlock: (lng, lat) => baseRepo.findRuralBlock(lng, lat),
    findNearestHighwayCorridor: () => null,
    findOfficeByJurisdiction: (d, o, dept) => baseRepo.findOfficeByJurisdiction(d, o, dept),
    findDistrictByText: async (txt) => baseRepo.findDistrictByText(txt),
    findAreaByTokens: async (_s, _d, tokens) => {
      if (tokens.some((t) => t.toLowerCase().includes("budhagaon"))) {
        return {
          stateCode: "MH",
          districtCode: "SAN",
          taluka: "Miraj",
          areaType: "RURAL",
          unitCode: "BDG_CT",
          unitName: "Budhagaon (CT)",
          gramPanchayatOrULB: "Budhagaon Gram Panchayat",
        };
      }
      return null;
    },
    findActiveOfficesInDynamo: async (deptCode, districtCode) => {
      if (deptCode === "RD" && districtCode === "SAN") {
        return [
          {
            officeId: "RD_SAN_MIR",
            deptCode: "RD",
            officeCode: "MIR",
            officeName: "Miraj Block Panchayat Samiti - Roads Cell",
            stateCode: "MH",
            districtCode: "SAN",
            taluka: "Miraj",
            areaType: "BOTH",
            villagesOrCitiesCovered: ["Budhagaon CT", "Kupwad", "Bedag", "Arag", "Wanlesswadi"],
            issuesSolved: ["Potholes", "Culverts", "Road Surface"],
            status: "ACTIVE",
            officeHeadUserId: "off_pravin_shinde_bdo",
            officeHeadName: "Pravin Shinde",
            officeHeadDesignation: "Block Development Officer (BDO)",
            deptHeadUserId: "off_rajesh_deshmukh_dh",
            deptHeadName: "Rajesh Deshmukh",
            departmentName: "Roads & Bridges Department",
            socialHandles: ["@SangliZP", "@MirajBDO"],
          },
        ];
      }
      return [];
    },
    findOfficeByIdInDynamo: async () => null,
  };

  const svc = new TurfGisServiceImpl(mockRepo, async () => "");
  const res = await svc.resolveCoordinates(
    16.8742,
    74.6191,
    "RD",
    undefined,
    "Near Bus Stand, Budhagaon, Miraj, Sangli, Maharashtra"
  );

  assert.equal(res.territoryMatched, true);
  assert.equal(res.district?.code, "SAN");
  assert.equal(res.hierarchyType, "RURAL");
  assert.equal(res.responsibleOffice?.officeId, "RD_SAN_MIR");
  assert.equal(res.responsibleOffice?.officeCode, "MIR");
  assert.equal(res.responsibleOffice?.headName, "Pravin Shinde");

  // Unmapped village returns territoryMatched: false for Unclaimed Queue
  const unmatched = await svc.resolveCoordinates(
    17.1,
    74.9,
    "RD",
    undefined,
    "Unknown Hamlet, Jath, Sangli, Maharashtra"
  );
  assert.equal(unmatched.territoryMatched, false);
  assert.equal(unmatched.district?.code, "SAN");
});
