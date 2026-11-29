import type { HouseholdMember } from "@/types/clinical";

export const WARD_METADATA = {
  wardNumber: 7,
  wardName: "Ward 7",
  panchayat: "Thrissur Block",
  phcName: "Thrissur FHC",
  district: "Thrissur, Kerala",
} as const;

export const WARD_7_HOUSEHOLDS: HouseholdMember[] = [
  {
    id: "ward7-h112-raghavan",
    wardNumber: 7,
    houseNumber: "112",
    name: "Raghavan",
    malayalamName: "രാഘവൻ",
    age: 71,
    gender: "M",
    conditions: ["Hypertension", "Type 2 Diabetes"],
    baselineBp: { systolic: 142, diastolic: 88 },
    baselineSugar: { valueMgDl: 168, type: "RBS" },
    prescribedMeds: [
      {
        genericName: "Telmisartan",
        brandName: "Telma",
        dosage: "40mg",
        schedule: "1-0-0 (Morning)",
      },
      {
        genericName: "Amlodipine",
        brandName: "Amlong",
        dosage: "5mg",
        schedule: "0-0-1 (Night)",
      },
      {
        genericName: "Metformin",
        brandName: "Glycomet",
        dosage: "500mg",
        schedule: "1-0-1 (After food)",
      },
    ],
    isPalliative: false,
    lastVisitDate: "2026-11-14",
  },
  {
    id: "ward7-h115-shantha",
    wardNumber: 7,
    houseNumber: "115",
    name: "Shantha",
    malayalamName: "ശാന്ത",
    age: 64,
    gender: "F",
    conditions: ["Type 2 Diabetes", "Hypertension", "Dyslipidemia"],
    baselineBp: { systolic: 136, diastolic: 84 },
    baselineSugar: { valueMgDl: 194, type: "RBS" },
    prescribedMeds: [
      {
        genericName: "Metformin",
        brandName: "Glycomet",
        dosage: "500mg",
        schedule: "1-0-1 (After food)",
      },
      {
        genericName: "Glimepiride",
        brandName: "Amaryl",
        dosage: "2mg",
        schedule: "1-0-0 (Before breakfast)",
      },
      {
        genericName: "Losartan",
        brandName: "Losar",
        dosage: "50mg",
        schedule: "1-0-0 (Morning)",
      },
      {
        genericName: "Atorvastatin",
        brandName: "Atorva",
        dosage: "10mg",
        schedule: "0-0-1 (Night)",
      },
    ],
    isPalliative: false,
    lastVisitDate: "2026-11-12",
  },
  {
    id: "ward7-h118-abdul-kareem",
    wardNumber: 7,
    houseNumber: "118",
    name: "Abdul Kareem",
    malayalamName: "അബ്ദുൽ കരീം",
    age: 58,
    gender: "M",
    conditions: ["Hypertension", "Coronary Artery Disease", "Dyslipidemia"],
    baselineBp: { systolic: 138, diastolic: 86 },
    baselineSugar: { valueMgDl: 132, type: "RBS" },
    prescribedMeds: [
      {
        genericName: "Telmisartan",
        brandName: "Telma",
        dosage: "40mg",
        schedule: "1-0-0 (Morning)",
      },
      {
        genericName: "Atorvastatin",
        brandName: "Atorva",
        dosage: "20mg",
        schedule: "0-0-1 (Night)",
      },
    ],
    isPalliative: false,
    lastVisitDate: "2026-11-18",
  },
  {
    id: "ward7-h121-mariamma",
    wardNumber: 7,
    houseNumber: "121",
    name: "Mariamma",
    malayalamName: "മറിയാമ്മ",
    age: 76,
    gender: "F",
    conditions: ["Post-Stroke Hemiparesis", "Hypertension", "Type 2 Diabetes"],
    baselineBp: { systolic: 146, diastolic: 86 },
    baselineSugar: { valueMgDl: 182, type: "RBS" },
    prescribedMeds: [
      {
        genericName: "Amlodipine",
        brandName: "Amlong",
        dosage: "5mg",
        schedule: "1-0-0 (Morning)",
      },
      {
        genericName: "Insulin",
        brandName: "Human Mixtard",
        dosage: "12U / 8U",
        schedule: "Before breakfast & dinner",
      },
      {
        genericName: "Atorvastatin",
        brandName: "Atorva",
        dosage: "10mg",
        schedule: "0-0-1 (Night)",
      },
      {
        genericName: "Paracetamol",
        brandName: "Dolo",
        dosage: "650mg",
        schedule: "SOS for pain/fever",
      },
    ],
    isPalliative: true,
    lastVisitDate: "2026-11-22",
  },
  {
    id: "ward7-h124-sukumaran",
    wardNumber: 7,
    houseNumber: "124",
    name: "Sukumaran",
    malayalamName: "സുകുമാരൻ",
    age: 62,
    gender: "M",
    conditions: ["Hypertension", "Chronic Kidney Disease"],
    baselineBp: { systolic: 148, diastolic: 90 },
    baselineSugar: { valueMgDl: 124, type: "RBS" },
    prescribedMeds: [
      {
        genericName: "Amlodipine",
        brandName: "Amlong",
        dosage: "10mg",
        schedule: "1-0-0 (Morning)",
      },
      {
        genericName: "Losartan",
        brandName: "Losar",
        dosage: "50mg",
        schedule: "0-0-1 (Night)",
      },
    ],
    isPalliative: false,
    lastVisitDate: "2026-11-10",
  },
  {
    id: "ward7-h129-naseema",
    wardNumber: 7,
    houseNumber: "129",
    name: "Naseema",
    malayalamName: "നസീമ",
    age: 55,
    gender: "F",
    conditions: ["Type 2 Diabetes", "Hypertension"],
    baselineBp: { systolic: 132, diastolic: 82 },
    baselineSugar: { valueMgDl: 144, type: "FBS" },
    prescribedMeds: [
      {
        genericName: "Metformin",
        brandName: "Glycomet",
        dosage: "1000mg",
        schedule: "1-0-1 (After food)",
      },
      {
        genericName: "Glimepiride",
        brandName: "Amaryl",
        dosage: "1mg",
        schedule: "1-0-0 (Before breakfast)",
      },
      {
        genericName: "Telmisartan",
        brandName: "Telma",
        dosage: "40mg",
        schedule: "1-0-0 (Morning)",
      },
    ],
    isPalliative: false,
    lastVisitDate: "2026-11-20",
  },
];

export const WARD_HOUSEHOLDS = WARD_7_HOUSEHOLDS;

export function getHouseholdMemberById(
  id: string,
): HouseholdMember | undefined {
  return WARD_7_HOUSEHOLDS.find((member) => member.id === id);
}

export function getHouseholdMemberByHouseNumber(
  houseNumber: string,
): HouseholdMember | undefined {
  const normalized = houseNumber.replace(/^#/, "").trim();
  return WARD_7_HOUSEHOLDS.find((member) => member.houseNumber === normalized);
}
