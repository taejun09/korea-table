const NEIS_URL = "https://open.neis.go.kr/hub/mealServiceDietInfo";

export async function fetchMeals(env, date) {
  const params = new URLSearchParams({
    KEY: env.NEIS_API_KEY,
    Type: "json",
    ATPT_OFCDC_SC_CODE: env.NEIS_OFFICE_CODE,
    SD_SCHUL_CODE: env.NEIS_SCHOOL_CODE,
    MLSV_YMD: date
  });
  const response = await fetch(`${NEIS_URL}?${params}`);
  if (!response.ok) throw new Error(`NEIS ${response.status}`);
  return response.json();
}

export function getMealRows(data) {
  return data?.mealServiceDietInfo?.[1]?.row ?? [];
}

export function cleanMealName(value) {
  return String(value || "")
    .replace(/\([^)]*\)/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .split("\n")
    .map((name) => name.trim())
    .join("\n");
}
