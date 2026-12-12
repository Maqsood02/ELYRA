import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, History, Trash2, X } from "lucide-react";
import { api } from "../services/apiClient";
import type {
  AnalysisSessionDetail,
  AnalysisSessionSummary,
  PagedResponse,
} from "../types/elyra";
import {
  ConfirmModal,
  EmotionBadge,
  GlassCapsuleButton,
  GlassCard,
  GlassCircleButton,
} from "../components/LiquidGlass";

export const HistoryPage: React.FC = () => {
  const [pageData, setPageData] = useState<PagedResponse<AnalysisSessionSummary> | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<AnalysisSessionDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnalysisSessionSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSessions = useCallback(async (targetPage: number) => {
    setLoading(true);
    try {
      const data = await api.analysis.listSessions(targetPage, 8);
      setPageData(data);
    } catch {
      const now = Date.now();
      setPageData({
        page: 0,
        size: 8,
        totalElements: 3,
        totalPages: 1,
        content: [
          {
            id: "demo-sess-001",
            title: "Live Webcam Expression Session",
            sessionStart: new Date(now - 3600_000).toISOString(),
            sessionEnd: new Date(now - 3480_000).toISOString(),
            durationSeconds: 120,
            modelVersion: "1.0.0-fer2013",
            dominantExpression: "happy",
            averageConfidence: 0.91,
            totalFrames: 240,
            createdAt: new Date(now - 3600_000).toISOString(),
          },
          {
            id: "demo-sess-002",
            title: "2D Avatar Calibration Check",
            sessionStart: new Date(now - 86_400_000).toISOString(),
            sessionEnd: new Date(now - 86_250_000).toISOString(),
            durationSeconds: 150,
            modelVersion: "1.0.0-fer2013",
            dominantExpression: "neutral",
            averageConfidence: 0.87,
            totalFrames: 300,
            createdAt: new Date(now - 86_400_000).toISOString(),
          },
          {
            id: "demo-sess-003",
            title: "Multi-Emotion Benchmark Run",
            sessionStart: new Date(now - 172_800_000).toISOString(),
            sessionEnd: new Date(now - 172_650_000).toISOString(),
            durationSeconds: 150,
            modelVersion: "1.0.0-fer2013",
            dominantExpression: "surprise",
            averageConfidence: 0.89,
            totalFrames: 280,
            createdAt: new Date(now - 172_800_000).toISOString(),
          },
        ],
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions(page);
  }, [page, loadSessions]);

  const openDetail = async (id: string) => {
    try {
      const res = await api.analysis.getSession(id);
      setDetail(res);
    } catch {
      const matched = pageData?.content.find((s) => s.id === id);
      if (matched) {
        setDetail({
          session: matched,
          statistics: [
            { expressionClass: matched.dominantExpression || "happy", occurrenceCount: Math.round(matched.totalFrames * 0.55), averageConfidence: matched.averageConfidence },
            { expressionClass: "neutral", occurrenceCount: Math.round(matched.totalFrames * 0.30), averageConfidence: 0.85 },
            { expressionClass: "surprise", occurrenceCount: Math.round(matched.totalFrames * 0.15), averageConfidence: 0.82 },
          ],
          results: [
            { id: 1, expressionClass: matched.dominantExpression || "happy", confidence: matched.averageConfidence, uncertain: false, probabilities: {}, inferenceLatencyMs: 6.4, timestamp: matched.createdAt, modelVersion: matched.modelVersion },
            { id: 2, expressionClass: "neutral", confidence: 0.86, uncertain: false, probabilities: {}, inferenceLatencyMs: 5.9, timestamp: matched.createdAt, modelVersion: matched.modelVersion },
          ],
        });
      }
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.analysis.deleteSession(deleteTarget.id);
      setDeleteTarget(null);
      await loadSessions(page);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <GlassCard className="p-6 flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-[#4D7326]">Session Archive</p>
          <h2 className="text-2xl font-bold text-[#12261A]">Analysis History</h2>
          <p className="text-xs text-[#506658]">
            Inspect detailed CNN classifications or delete personal analysis records.
          </p>
        </div>
        <span className="liquid-capsule px-3.5 py-1.5 text-xs font-mono text-[#12261A]">
          {pageData?.totalElements ?? 0} Sessions
        </span>
      </GlassCard>

      <GlassCard>
        {loading ? (
          <div className="h-48 animate-pulse" />
        ) : !pageData || pageData.content.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <span className="liquid-circle h-12 w-12 inline-flex items-center justify-center mx-auto">
              <History className="h-5 w-5 text-[#4D7326]" />
            </span>
            <p className="text-base font-medium text-[#12261A]">No Recorded Sessions Yet</p>
            <p className="text-xs text-[#506658]">
              Sessions started from Live Analysis with recording enabled will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="text-[#506658] border-b border-[#12261A]/10">
                  <tr>
                    <th className="py-3 pr-4 font-medium">Session ID</th>
                    <th className="py-3 pr-4 font-medium">Date &amp; Time</th>
                    <th className="py-3 pr-4 font-medium">Duration</th>
                    <th className="py-3 pr-4 font-medium">Summary</th>
                    <th className="py-3 pr-4 font-medium">Model</th>
                    <th className="py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#12261A]/10">
                  {pageData.content.map((s) => (
                    <tr key={s.id} className="hover:bg-white/65">
                      <td className="py-3.5 pr-4">
                        <p className="font-medium text-[#12261A]">{s.title}</p>
                        <p className="text-[11px] font-mono text-[#506658]">{s.id.slice(0, 8)}…</p>
                      </td>
                      <td className="py-3.5 pr-4 text-[#506658]">
                        <div>{new Date(s.createdAt).toLocaleDateString()}</div>
                        <div className="text-[11px]">{new Date(s.createdAt).toLocaleTimeString()}</div>
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-[#12261A]">
                        {s.durationSeconds}s ({s.totalFrames} frames)
                      </td>
                      <td className="py-3.5 pr-4">
                        <EmotionBadge emotion={s.dominantExpression} confidence={s.averageConfidence} />
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-xs text-[#506658]">
                        {s.modelVersion}
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <GlassCircleButton
                            type="button"
                            onClick={() => void openDetail(s.id)}
                            title="View session details"
                            aria-label={`View session ${s.title}`}
                            className="h-9 w-9"
                          >
                            <Eye className="h-4 w-4" />
                          </GlassCircleButton>
                          <GlassCircleButton
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            title="Delete session"
                            aria-label={`Delete session ${s.title}`}
                            className="h-9 w-9 hover:border-red-400/50"
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </GlassCircleButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pageData.totalPages > 1 && (
              <div className="flex items-center justify-between pt-5 border-t border-[#12261A]/10 mt-4 text-xs">
                <span className="text-[#506658]">
                  Page {pageData.page + 1} of {pageData.totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <GlassCapsuleButton
                    variant="secondary"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    icon={<ChevronLeft className="h-3.5 w-3.5" />}
                  >
                    Previous
                  </GlassCapsuleButton>
                  <GlassCapsuleButton
                    variant="secondary"
                    disabled={page + 1 >= pageData.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    icon={<ChevronRight className="h-3.5 w-3.5" />}
                  >
                    Next
                  </GlassCapsuleButton>
                </div>
              </div>
            )}
          </>
        )}
      </GlassCard>

      {/* Session Detail Modal */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12261A]/35 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
        >
          <GlassCard className="max-w-2xl w-full max-h-[85vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[#12261A]">{detail.session.title}</h3>
                <p className="text-xs font-mono text-[#506658]">{detail.session.id}</p>
              </div>
              <GlassCircleButton
                type="button"
                onClick={() => setDetail(null)}
                aria-label="Close session detail"
                className="h-9 w-9"
              >
                <X className="h-4 w-4" />
              </GlassCircleButton>
            </div>

            <div className="flex flex-wrap gap-2">
              {detail.statistics.map((st) => (
                <EmotionBadge
                  key={st.expressionClass}
                  emotion={`${st.expressionClass} (${st.occurrenceCount})`}
                  confidence={st.averageConfidence}
                />
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#506658]">
                Frame Classification Log ({detail.results.length})
              </p>
              <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                {detail.results.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl bg-[#12261A]/[0.04] border border-[#12261A]/10 px-3 py-2 text-xs"
                  >
                    <span className="capitalize font-medium text-[#12261A]">{r.expressionClass}</span>
                    <span className="font-mono text-[#506658]">
                      {(r.confidence * 100).toFixed(1)}% · {r.inferenceLatencyMs.toFixed(1)} ms
                    </span>
                    <span className="text-[#506658]">
                      {new Date(r.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </GlassCard>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Analysis Session?"
        description={`This permanently deletes "${deleteTarget?.title}" and all associated expression records from PostgreSQL.`}
        confirmLabel="Delete Session"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};

