import {
  fetchMeals,
  getMealRows
} from "../_shared/meals.js";

const SITE_URL = "https://meal.example.com/";
const CARD_IMAGE_VERSION = "2";

const MEAL_LABELS = {
  "1": { emoji: "🌅", name: "아침 식사" },
  "2": { emoji: "☀️", name: "점심 식사" },
  "3": { emoji: "🌙", name: "저녁 식사" }
};

export async function onRequestPost({ request, env }) {
  try {
    const payload = await request.json();
    const utterance = payload?.userRequest?.utterance || "오늘 급식";
    const dayOffset = utterance.replace(/\s/g, "").includes("내일") ? 1 : 0;
    const targetDate = getKoreanDate(dayOffset);
    const mealData = await fetchMeals(env, targetDate.compact);
    const rows = getMealRows(mealData);

    if (rows.length === 0) {
      return kakaoResponse({
        outputs: [
          {
            textCard: {
              title: `🍽️ ${targetDate.label} 급식`,
              description: "등록된 급식 정보가 없어요.",
              buttons: [siteButton()]
            }
          }
        ],
        quickReplies: quickReplies(dayOffset)
      });
    }

    const cards = rows.slice(0, 3).map((meal) => {
      const label = MEAL_LABELS[meal.MMEAL_SC_CODE] || {
        emoji: "🍽️",
        name: meal.MMEAL_SC_NM || "급식"
      };
      const calories = meal.CAL_INFO || "열량 정보 없음";

      return {
        title: `${label.emoji} ${label.name} · ${targetDate.label}`,
        description: `전체 메뉴와 열량을 카드 이미지에서 확인하세요.\n🔥 ${calories}`,
        thumbnail: {
          imageUrl: `${SITE_URL}api/meal-card?date=${targetDate.compact}&type=${meal.MMEAL_SC_CODE}&v=${CARD_IMAGE_VERSION}`,
          altText: `${label.name} 급식 이미지`,
          fixedRatio: false
        },
        buttons: [siteButton()]
      };
    });

    return kakaoResponse({
      outputs: [
        {
          carousel: {
            type: "basicCard",
            items: cards
          }
        }
      ],
      quickReplies: quickReplies(dayOffset)
    });
  } catch (error) {
    console.error("Kakao meal skill error", error);

    return kakaoResponse({
      outputs: [
        {
          simpleText: {
            text: "급식 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요."
          }
        }
      ],
      quickReplies: quickReplies(0)
    });
  }
}

export function onRequestGet() {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: { Allow: "POST" }
  });
}

function siteButton() {
  return {
    action: "webLink",
    label: "상세 정보 보기",
    webLinkUrl: SITE_URL
  };
}

function quickReplies(dayOffset) {
  return [
    {
      action: "message",
      label: dayOffset === 0 ? "📅 내일 급식" : "🍱 오늘 급식",
      messageText: dayOffset === 0 ? "내일 급식" : "오늘 급식"
    },
    {
      action: "message",
      label: "🌐 전체 급식표",
      messageText: "전체 급식표"
    }
  ];
}

function getKoreanDate(dayOffset) {
  const date = new Date(Date.now() + dayOffset * 86400000);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const weekdays = {
    Sun: "일",
    Mon: "월",
    Tue: "화",
    Wed: "수",
    Thu: "목",
    Fri: "금",
    Sat: "토"
  };

  return {
    compact: `${values.year}${values.month}${values.day}`,
    label: `${Number(values.month)}월 ${Number(values.day)}일 (${weekdays[values.weekday]})`
  };
}

function kakaoResponse(template) {
  return new Response(
    JSON.stringify({
      version: "2.0",
      template
    }),
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    }
  );
}
