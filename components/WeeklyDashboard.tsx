"use client";

import React, { useMemo, Suspense } from "react";
import { ExternalLink } from "lucide-react";
import WeekSelector from "./WeekSelector";
import type { WeeklyPriceRow, WeeklyNewsRow, WeeklyIntradayRow, WeeklyChartPoint } from "@/lib/sheets";
import type { FxRate } from "@/lib/fx";
import MiniStockChart from "./MiniStockChart";
import PeerComparisonTable from "./PeerComparisonTable";
import { krxPeriod, usPeriod, closedLabel, addDaysIso, weekdayIndex } from "@/lib/tradingPeriod";

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

// 2026-10-01: weekly_prices는 종목코드를 "012450"처럼 앞자리 0 포함 텍스트로 보관하지만,
// weekly_intraday_price는 구글시트가 숫자로 자동 변환해 "12450"처럼 0이 빠진 채로 쌓여 있음
// (해당 시트는 20,000행이 넘어 전부 재정리하기보다 비교 시점에 정규화하는 쪽이 안전함).
// 숫자로만 된 코드는 선행 0을 제거해 비교하고, 영문 포함 코드(SPCX 등)는 그대로 둠.
function normalizeStockCode(code: string): string {
  const trimmed = (code ?? "").trim();
  if (trimmed === "") return trimmed;
  const n = Number(trimmed);
  return Number.isFinite(n) ? String(n) : trimmed;
}

function koreanDateLabel(dateStr: string) {
  if (!dateStr) return "-";
  const wd = WEEKDAY_KO[weekdayIndex(dateStr)];
  const [y, m, d] = dateStr.split("-");
  return `${y}년 ${parseInt(m)}월 ${parseInt(d)}일 (${wd})`;
}

function fmt(n: number | null) {
  if (n == null) return "-";
  return n.toLocaleString("ko-KR");
}

function LabelChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block whitespace-nowrap text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
      {children}
    </span>
  );
}

function PctCell({ v, size = "base" }: { v: number | null; size?: "base" | "lg" }) {
  if (v == null) return <span className="text-slate-600">-</span>;
  const up = v > 0;
  const flat = v === 0;
  const color = flat ? "text-slate-400" : up ? "text-red-400" : "text-blue-400";
  const arrow = flat ? "―" : up ? "▲" : "▼";
  const sizeClass = size === "lg" ? "text-[19px] sm:text-[21px]" : "";
  return (
    <span className={`inline-flex items-center gap-1 font-bold tabular-nums ${sizeClass} ${color}`}>
      <span>{arrow}</span>{Math.abs(v).toFixed(2)}%
    </span>
  );
}

function NewsSection({ news }: { news: WeeklyNewsRow[] }) {
  const byCompany = useMemo(() => {
    const map = new Map<string, WeeklyNewsRow[]>();
    news.forEach((n) => {
      if (!map.has(n.name)) map.set(n.name, []);
      map.get(n.name)!.push(n);
    });
    // 직접 추가한 기사(manual) 먼저, 그다음 보도 언론사 수 많은 순
    map.forEach((arr) => arr.sort((a, b) => Number(!!b.manual) - Number(!!a.manual) || b.outletCount - a.outletCount));
    return Array.from(map.entries());
  }, [news]);

  if (!byCompany.length) {
    return (
      <div className="bg-slate-900/70 border border-slate-700 rounded-xl px-6 py-10 text-center text-slate-500 text-sm">
        이번 주 수집된 관련 뉴스가 없습니다.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {byCompany.map(([name, items]) => (
        <div key={name} className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
          <h3 className="text-[14px] font-bold text-slate-100 mb-2.5">{name}</h3>
          <div className="flex flex-col gap-2.5">
            {items.map((n, i) => (
              <a
                key={i}
                href={n.link}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start gap-1.5 text-[12.5px] text-slate-300 hover:text-amber-300 transition-colors"
              >
                <ExternalLink size={12} className="mt-0.5 shrink-0 opacity-50 group-hover:opacity-100" />
                <span className="leading-snug">
                  {n.title}
                  <span className="text-slate-500 font-normal"> · {n.source}</span>
                </span>
              </a>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// 원본 리포트와 같은 순서: 지수 -> 해외 -> 이노스페이스 -> 국내 나머지, 전부 하나의 표로
function RetArrow({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-600 text-[15px] font-bold">-</span>;
  const up = v > 0;
  const flat = v === 0;
  const color = flat ? "text-slate-400" : up ? "text-red-400" : "text-blue-400";
  const arrow = flat ? "―" : up ? "▲" : "▼";
  return (
    <span className={`inline-flex items-center gap-1 font-bold tabular-nums text-[15px] ${color}`}>
      <span>{arrow}</span>{Math.abs(v).toFixed(2)}%
    </span>
  );
}

function addDaysStr(dateStr: string, n: number) {
  return addDaysIso(dateStr, n);
}

function ChartGrid({
  rows,
  innospaceIntraday,
  peerIntraday,
  news,
}: {
  rows: WeeklyPriceRow[];
  innospaceIntraday: { date: string; time: string; price: number }[];
  peerIntraday: WeeklyIntradayRow[];
  news: WeeklyNewsRow[];
}) {
  // 지수는 원본 리포트에서도 개별 차트가 없었으므로 제외
  const companies = rows.filter((r) => r.category !== "index");

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {companies.map((r) => {
        const isInnospace = r.code === "462350";
        const isUs = r.category === "us";
        // 표·뉴스와 동일한 리포트 주간(월~금)으로만 차트를 고정 - 계속 누적해서 보여주지 않고,
        // 다음 주 리포트(다음 월요일)가 새로 나올 때까지는 이 범위 그대로 유지됨
        const weekStart = r.refFriday ? addDaysStr(r.refFriday, -4) : "";
        const weekEndExclusive = r.refFriday ? addDaysStr(r.refFriday, 1) : "";
        const inWeek = (date: string) => date >= weekStart && date < weekEndExclusive;

        const points = isInnospace
          ? innospaceIntraday.filter((p) => inWeek(p.date))
          : peerIntraday
              .filter((p) => normalizeStockCode(p.code) === normalizeStockCode(r.code) && inWeek(p.tradeDate))
              .map((p) => ({ date: p.tradeDate, time: p.time, price: p.price }));
        // 직접 추가한 기사(manual)를 맨 위에 (같은 그룹 안에서는 시트 순서 유지)
        const companyNews = news
          .filter((n) => n.name === r.name)
          .sort((a, b) => Number(!!b.manual) - Number(!!a.manual));

        return (
          <div
            key={`${r.category}-${r.code}`}
            className={`bg-slate-900/60 border rounded-xl p-3.5 ${
              isInnospace ? "border-amber-400/30" : "border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between mb-2.5 gap-2">
              <span className={`text-[14px] font-semibold truncate ${isInnospace ? "text-amber-300" : "text-slate-200"}`}>
                {r.name}
              </span>
              <RetArrow v={r.ret1w} />
            </div>
            <MiniStockChart points={points} isUs={isUs} prevClose={r.prevClose} />

            <div className="mt-3 pt-3 border-t border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">최신뉴스</div>
              {companyNews.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {companyNews.map((n, i) => (
                    <a
                      key={i}
                      href={n.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start gap-1.5 text-[12px] text-slate-300 hover:text-amber-300 transition-colors"
                    >
                      <ExternalLink size={11} className="mt-0.5 shrink-0 opacity-50 group-hover:opacity-100" />
                      <span className="leading-snug line-clamp-2">
                        {n.title}
                        <span className="text-slate-500 font-normal"> · {n.source}</span>
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-slate-600">이번 주 발간된 관련 뉴스가 없습니다.</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function orderForComparison(rows: WeeklyPriceRow[]): WeeklyPriceRow[] {
  const indices = rows.filter((r) => r.category === "index");
  const us = rows.filter((r) => r.category === "us");
  const innospace = rows.filter((r) => r.code === "462350");
  const otherDomestic = rows.filter((r) => r.category === "domestic" && r.code !== "462350");
  return [...indices, ...us, ...innospace, ...otherDomestic];
}

export default function WeeklyDashboard({
  prices,
  news,
  innospaceIntraday,
  peerIntraday,
  weekChartData,
  fx,
  availableWeeks,
  selectedWeek,
}: {
  prices: WeeklyPriceRow[];
  news: WeeklyNewsRow[];
  innospaceIntraday: { date: string; time: string; price: number }[];
  peerIntraday: WeeklyIntradayRow[];
  weekChartData: WeeklyChartPoint[];
  fx: FxRate | null;
  availableWeeks: string[];
  selectedWeek: string | null;
}) {
  const orderedRows = useMemo(() => orderForComparison(prices), [prices]);
  const indices = useMemo(() => prices.filter((r) => r.category === "index"), [prices]);

  if (!prices.length) {
    return (
      <div className="bg-slate-900/70 border border-slate-700 rounded-xl px-6 py-14 text-center">
        <p className="text-slate-400 text-sm">
          아직 주간 데이터가 없습니다. 매주 월요일 자동 수집 이후 표시됩니다.
        </p>
      </div>
    );
  }

  const refFriday = prices[0]?.refFriday || "";
  const weekStart = refFriday ? addDaysIso(refFriday, -4) : "";
  const periodLabel = (d: string) => {
    if (!d) return "-";
    const [y, m, day] = d.split("-");
    const wd = ["일", "월", "화", "수", "목", "금", "토"][weekdayIndex(d)];
    return `${y}.${m}.${day}(${wd})`;
  };

  // 시장별 실제 거래기간 (달력이 아니라 그 주 실제 거래 데이터 기준 → 휴장일이 자동 반영됨)
  const krPeriod = krxPeriod(
    weekChartData,
    prices.filter((r) => r.category === "domestic").map((r) => r.code),
    weekStart,
    refFriday
  );
  const usPeriodInfo = usPeriod(
    weekChartData,
    prices.filter((r) => r.category === "us").map((r) => r.code),
    weekStart,
    refFriday
  );
  const holidayTag = (label: string) => (
    <span key={label} className="inline-block whitespace-nowrap text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300">
      {label}
    </span>
  );

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <p className="text-[14px] sm:text-[15px] font-semibold text-slate-200">
            기준주간 {periodLabel(weekStart)} ~ {periodLabel(refFriday)}
          </p>
          {(krPeriod || usPeriodInfo) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-medium" style={{ color: "#9FB0C7" }}>
              {krPeriod && <span>국내 {krPeriod.days}거래일</span>}
              {krPeriod?.closed.map((g) => holidayTag(closedLabel(g)))}
              {krPeriod && usPeriodInfo && <span className="text-slate-600">|</span>}
              {usPeriodInfo && <span>미국 {usPeriodInfo.days}거래일</span>}
              {usPeriodInfo?.closed.map((g) => holidayTag("미국 " + closedLabel(g)))}
            </div>
          )}
        </div>
        <Suspense fallback={<div style={{ height: 34 }} />}>
          <WeekSelector availableWeeks={availableWeeks} selectedWeek={selectedWeek} />
        </Suspense>
      </div>
      {selectedWeek && availableWeeks[0] && selectedWeek !== availableWeeks[0] && (
        <div className="mb-4 px-3 py-2 rounded-lg bg-amber-400/10 border border-amber-400/30 text-[13px] text-amber-300 font-medium">
          지난 리포트를 보고 계십니다 ({selectedWeek} 생성분) · 최신 데이터가 아닙니다
        </div>
      )}
      {/* 시장 지수 주간 동향 */}
      {indices.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <span className="w-1 h-4 bg-amber-400 rounded-sm shrink-0" />
            <h2 className="section-title">시장지수 주간 동향</h2>
          </div>
          <p className="text-[13px] sm:text-[14px] font-medium mb-3" style={{ color: "#9FB0C7" }}>
            <span className="font-semibold">기준기간</span>{" "}
            {krPeriod
              ? `${periodLabel(krPeriod.first)} ~ ${periodLabel(krPeriod.last)} (${krPeriod.days}거래일)`
              : `${periodLabel(weekStart)} ~ ${periodLabel(refFriday)}`}
          </p>
          <div className="grid grid-cols-2 gap-3">
            {indices.map((idx) => {
              const chgPt = idx.close != null && idx.prevClose != null ? idx.close - idx.prevClose : null;
              const rangePt = idx.weekHigh != null && idx.weekLow != null ? idx.weekHigh - idx.weekLow : null;
              const rangePct = rangePt != null && idx.weekLow ? (rangePt / idx.weekLow) * 100 : null;
              return (
                <div key={idx.code} className="bg-slate-900/70 border border-slate-700 rounded-lg" style={{ height: "auto", minHeight: 0, padding: "14px 18px" }}>
                  <div className="flex flex-col" style={{ gap: "8px" }}>
                    {/* 상단: 왼쪽 지수명+값, 오른쪽 주간고저폭 - 제목과 수치가 바로 붙도록 gap 최소화 */}
                    <div className="grid items-start" style={{ gridTemplateColumns: "minmax(0, 1fr) auto", gap: "20px" }}>
                      <div className="flex flex-col min-w-0" style={{ gap: "5px" }}>
                        <div className="text-[15px] sm:text-[16px] font-bold text-slate-200">{idx.name}</div>
                        <div className="flex items-baseline flex-wrap" style={{ gap: "10px" }}>
                          <span className="metric-value-primary text-slate-100">{idx.close?.toLocaleString("ko-KR")}</span>
                          <PctCell v={idx.ret1w} size="lg" />
                          {chgPt != null && (
                            <span className={`text-[12px] font-medium tabular-nums ${chgPt >= 0 ? "text-red-400" : "text-blue-400"}`}>
                              {chgPt >= 0 ? "+" : ""}{chgPt.toFixed(2)}pt
                            </span>
                          )}
                        </div>
                      </div>
                      {rangePt != null && (
                        <div className="text-right shrink-0">
                          <div className="text-[13px] sm:text-[14px] font-semibold text-slate-400">주간 고저폭</div>
                          <div className="text-[17px] sm:text-[19px] font-bold text-slate-100 tabular-nums leading-tight">
                            {rangePt.toFixed(2)}pt
                          </div>
                          {rangePct != null && (
                            <div className="text-[13px] sm:text-[14px] font-semibold text-slate-400 tabular-nums">
                              최저 대비 {rangePct.toFixed(2)}%
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 구분선 */}
                    <div className="border-t border-slate-800" />

                    {/* 하단: 날짜종가(2행) / 최고·최저(2행) / YTD(2행 세로중앙) - 명시적 3열×2행 그리드 */}
                    <div
                      className="grid text-[12px] font-medium tabular-nums"
                      style={{
                        gridTemplateColumns: "minmax(150px, 1.1fr) minmax(180px, 1fr) minmax(95px, auto)",
                        gridTemplateAreas: `"date1 high ytd" "date2 low ytd"`,
                        columnGap: "14px",
                        rowGap: "7px",
                        alignItems: "center",
                      }}
                    >
                      <div style={{ gridArea: "date1" }} className="flex items-center gap-2">
                        <LabelChip>{(idx.weekOpenDate || krPeriod?.first || weekStart).slice(5).replace("-", "/")}</LabelChip>
                        <span className="text-[13px] font-bold text-slate-200">{(idx.weekOpenClose ?? idx.prevClose)?.toLocaleString("ko-KR")}</span>
                      </div>
                      <div style={{ gridArea: "date2" }} className="flex items-center gap-2">
                        <LabelChip>{(krPeriod?.last || refFriday).slice(5).replace("-", "/")}</LabelChip>
                        <span className="text-[13px] font-bold text-slate-200">{idx.close?.toLocaleString("ko-KR")}</span>
                      </div>
                      <div style={{ gridArea: "high" }} className="flex items-center gap-2 pl-3 border-l border-slate-800">
                        <LabelChip>최고</LabelChip><span className="text-slate-300">{idx.weekHigh?.toLocaleString("ko-KR")}</span>
                      </div>
                      <div style={{ gridArea: "low" }} className="flex items-center gap-2 pl-3 border-l border-slate-800">
                        <LabelChip>최저</LabelChip><span className="text-slate-300">{idx.weekLow?.toLocaleString("ko-KR")}</span>
                      </div>
                      <div style={{ gridArea: "ytd" }} className="flex flex-col items-start justify-center gap-1 pl-3 border-l border-slate-800">
                        <LabelChip>YTD</LabelChip>
                        <PctCell v={idx.retYtd} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-10">
        <PeerComparisonTable rows={orderedRows} weekChartData={weekChartData} fx={fx} krPeriod={krPeriod} usPeriod={usPeriodInfo} />
      </div>

      <div className="flex items-center gap-3 mb-4">
        <span className="w-1 h-4 bg-amber-400 rounded-sm shrink-0" />
        <h2 className="section-title">종목별 주가 추이 및 최신뉴스</h2>
      </div>
      <div>
        <ChartGrid rows={orderedRows} innospaceIntraday={innospaceIntraday} peerIntraday={peerIntraday} news={news} />
      </div>
    </div>
  );
}
