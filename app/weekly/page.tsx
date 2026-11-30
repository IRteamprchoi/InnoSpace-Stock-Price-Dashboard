import DashboardLayout from "@/components/DashboardLayout";
import WeeklyDashboard from "@/components/WeeklyDashboard";
import {
  getWeeklyPrices, getWeeklyNews, getIntradayData, getWeeklyIntradayPrice, getWeeklyChartData,
  latestReportOnly, selectReportOnly, listAvailableReports, dedupeBy,
} from "@/lib/sheets";
import { isLowQuality } from "@/lib/newsFilter";

// 접속할 때마다 최신 주간 데이터를 다시 가져옴
export const dynamic = "force-dynamic";

export default async function WeeklyPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week: selectedWeek } = await searchParams;

  const [allPrices, allNews, dailyIntraday, weeklyIntraday, allChartData] = await Promise.all([
    getWeeklyPrices(),
    getWeeklyNews(),
    getIntradayData(),        // 이노스페이스: 일간 대시보드가 5분마다 쌓아온 실제 장중 데이터 재사용
    getWeeklyIntradayPrice(), // 국내 14 + 해외 3: 15분마다 쌓이는 실제 장중 데이터
    getWeeklyChartData(),     // 종목별 그 주 실제 거래일별 시가/고가/저가/종가 (공휴일은 애초에 데이터가 없음)
  ]);

  // weekly_prices/weekly_news는 매주 계속 누적되므로, 기본은 최신 리포트를 보여주되
  // ?week=2026-07-24 같은 쿼리로 지난 리포트를 선택해서 볼 수 있음 ("지난 리포트 보기")
  const prices = dedupeBy(selectReportOnly(allPrices, selectedWeek), (r) => `${r.category}:${r.code}`);
  // 2026-11-17: 같은 기사가 두 회사에 함께 걸리는 경우(예: "AP위성 … 컨텍과의 시너지")에도 각 회사 카드에
  // 모두 보여야 하므로, 중복 제거는 "회사+기사링크" 기준으로만 함. (예전엔 전체 링크 기준으로 한 번 더 중복을
  // 지워서 먼저 나온 회사 카드에만 보이고 나머지 회사 카드에서는 빠지던 문제가 있었음)
  const news = dedupeBy(selectReportOnly(allNews, selectedWeek), (r) => `${r.name}:${r.link}`)
    .filter((r) => r.manual || !isLowQuality(r.title)); // 직접 추가한 기사는 품질 필터 적용 안 함
  const chartData = dedupeBy(selectReportOnly(allChartData, selectedWeek), (r) => `${r.code}:${r.date}`);
  const availableWeeks = listAvailableReports(allPrices);

  // 환율은 "지금 조회한 값"이 아니라, 이 리포트가 생성될 때(그 주 월요일) 스크립트가 같이
  // 저장해둔 값을 그대로 사용 - 몇 주 지난 리포트를 봐도 그때 당시 환율이 그대로 표시되도록
  const fxRow = prices.find((r) => r.fxRate != null);
  const fx = fxRow ? { usdToKrw: fxRow.fxRate!, asOfDate: fxRow.fxDate || fxRow.reportDate } : null;

  // 2026-10-06: ts("yyyy-MM-dd H:mm:ss", 시가 한 자리면 0패딩 없음, 예: "9:03:16")를 문자열로
  // 비교하면 "9:03:16" < "10:03:16"이 false로 판정돼(문자 '9' > '1') 10시 이후 데이터가 9시보다
  // 앞으로 와버려, 차트가 15시까지 그려지다 9시로 되돌아가 다시 그려지는 것처럼 보이는 문제가
  // 있었음. 날짜·시 패딩을 보정해 실제 시각(epoch ms)으로 비교해야 안전함.
  const parseIntradayTs = (ts: string): number => {
    const m = (ts || "").match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2}):(\d{2})$/);
    if (!m) return 0;
    const [, y, mo, d, h, mi, s] = m;
    return new Date(`${y}-${mo}-${d}T${h.padStart(2, "0")}:${mi}:${s}+09:00`).getTime();
  };
  const innospaceIntraday = [...dailyIntraday]
    .sort((a, b) => parseIntradayTs(a.ts) - parseIntradayTs(b.ts))
    .map((d) => ({ date: d.ts.slice(0, 10), time: d.ts.slice(11, 16), price: d.price }));

  return (
    <DashboardLayout title="이노스페이스 주간 주가 및 매매 동향">
      <WeeklyDashboard
        prices={prices}
        news={news}
        innospaceIntraday={innospaceIntraday}
        peerIntraday={weeklyIntraday}
        weekChartData={chartData}
        fx={fx}
        availableWeeks={availableWeeks}
        selectedWeek={prices[0]?.reportDate || null}
      />
    </DashboardLayout>
  );
}
