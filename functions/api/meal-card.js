import {
  GoogleFont,
  ImageResponse,
  cache
} from "@cf-wasm/og/workerd";
import { t } from "@cf-wasm/og/html-to-react";
import {
  cleanMealName,
  fetchMeals,
  getMealRows
} from "../_shared/meals.js";

const MEAL_STYLES = {
  "1": { name: "아침 식사", accent: "#fb923c", soft: "#fff7ed" },
  "2": { name: "점심 식사", accent: "#eab308", soft: "#fefce8" },
  "3": { name: "저녁 식사", accent: "#6366f1", soft: "#eef2ff" }
};

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const date = url.searchParams.get("date");
  const type = url.searchParams.get("type");

  if (!/^\d{8}$/.test(date || "") || !MEAL_STYLES[type]) {
    return new Response("Invalid card parameters", { status: 400 });
  }

  cache.setExecutionContext(context);

  try {
    const data = await fetchMeals(context.env, date);
    const meal = getMealRows(data).find((row) => row.MMEAL_SC_CODE === type);

    if (!meal) {
      return new Response("Meal not found", { status: 404 });
    }

    const style = MEAL_STYLES[type];
    const menu = cleanMealName(meal.DDISH_NM).split("\n").filter(Boolean);
    const midpoint = Math.ceil(menu.length / 2);
    const leftItems = menu.slice(0, midpoint);
    const rightItems = menu.slice(midpoint);
    const dateLabel = formatDate(date);
    const html = renderCard({
      style,
      dateLabel,
      leftItems,
      rightItems,
      calories: meal.CAL_INFO || "열량 정보 없음"
    });

    const response = await ImageResponse.async(t(html), {
      width: 800,
      height: 400,
      defaultFont: new GoogleFont("Noto Sans KR")
    });

    response.headers.set("Cache-Control", "public, max-age=21600");
    return response;
  } catch (error) {
    console.error("Meal card image error", error);
    return new Response("Failed to render meal card", { status: 500 });
  }
}

function renderCard({ style, dateLabel, leftItems, rightItems, calories }) {
  return `
    <div style="display:flex;width:800px;height:400px;font-family:'Noto Sans KR';background:${style.soft};color:#18181b;padding:34px 44px;position:relative;overflow:hidden;">
      <div style="display:flex;position:absolute;right:-90px;top:-130px;width:330px;height:330px;border-radius:999px;background:${style.accent};opacity:0.13;"></div>
      <div style="display:flex;position:absolute;left:-70px;bottom:-150px;width:280px;height:280px;border-radius:999px;background:${style.accent};opacity:0.09;"></div>
      <div style="display:flex;flex-direction:column;width:712px;height:332px;">
        <div style="display:flex;height:92px;align-items:flex-end;justify-content:space-between;border-bottom:2px solid rgba(24,24,27,0.10);padding-bottom:16px;">
          <div style="display:flex;flex-direction:column;">
            <div style="display:flex;font-size:18px;font-weight:700;color:${style.accent};letter-spacing:1px;">한국 밥상</div>
            <div style="display:flex;font-size:34px;font-weight:700;margin-top:4px;">${style.name}</div>
          </div>
          <div style="display:flex;font-size:25px;font-weight:700;">${escapeHtml(dateLabel)}</div>
        </div>
        <div style="display:flex;width:712px;height:190px;padding-top:16px;gap:30px;">
          <div style="display:flex;flex-direction:column;width:341px;">${renderItems(leftItems, style.accent)}</div>
          <div style="display:flex;flex-direction:column;width:341px;">${renderItems(rightItems, style.accent)}</div>
        </div>
        <div style="display:flex;width:712px;height:28px;justify-content:flex-end;font-size:18px;font-weight:700;color:#71717a;">${escapeHtml(calories)}</div>
      </div>
    </div>`;
}

function renderItems(items, accent) {
  return items
    .map(
      (item) =>
        `<div style="display:flex;height:38px;align-items:center;font-size:22px;font-weight:600;line-height:1;"><span style="display:flex;width:8px;height:8px;border-radius:99px;background:${accent};margin-right:12px;"></span>${escapeHtml(item)}</div>`
    )
    .join("");
}

function formatDate(compactDate) {
  const year = Number(compactDate.slice(0, 4));
  const month = Number(compactDate.slice(4, 6));
  const day = Number(compactDate.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  const weekday = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    weekday: "long"
  }).format(date);

  return `${year}년 ${month}월 ${day}일 ${weekday}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
