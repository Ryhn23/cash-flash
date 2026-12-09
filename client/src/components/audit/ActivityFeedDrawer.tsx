import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { useAppStore } from '../../store/useAppStore.js';
import { api } from '../../api/client.js';
import type { AuditLogItem } from '../../types/index.js';
import { formatDateIndo } from '../../utils/format.js';
import { formatAuditEntry } from '../../utils/auditFormat.js';
import { useTranslation } from '../../i18n/index.js';
import { EASE_CORPORATE, MOTION_DURATION, ExpandablePanel } from '../../utils/motion.js';
import clsx from 'clsx';

export const ActivityFeedDrawer: React.FC = () => {
  const { isActivityDrawerOpen, setActivityDrawerOpen, activeGroup } = useAppStore();
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const { t, lang } = useTranslation();

  const { data, isLoading, refetch } = useQuery<{ success: boolean; logs: AuditLogItem[] }>({
    queryKey: ['audit-logs', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/audit`) : Promise.resolve({ success: true, logs: [] })),
    enabled: isActivityDrawerOpen && !!activeGroup,
    refetchInterval: 15000,
  });

  const logs = data?.logs || [];

  return (
    <AnimatePresence>
      {isActivityDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
            onClick={() => setActivityDrawerOpen(false)}
            className="absolute inset-0 bg-black/45"
            aria-hidden="true"
          />

          <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: MOTION_DURATION.drawer, ease: EASE_CORPORATE }}
              className="w-screen max-w-md bg-white border-l border-[#C4CBD4] shadow-lg flex flex-col no-gradient"
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-[#DFE3E8] flex items-center justify-between bg-[#F7F8FA]">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-[3px] bg-[#1F2937] text-white flex items-center justify-center text-xs">
                    <i className="fa-solid fa-clock-rotate-left" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827]">{t('audit.drawerTitle')}</h3>
                    <p className="text-[11px] text-[#6B7280]">
                      {t('audit.groupPrefix')} {activeGroup?.name || '-'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => refetch()}
                    className="w-7 h-7 rounded-[3px] hover:bg-[#ECEEF2] text-[#6B7280] hover:text-[#111827] flex items-center justify-center transition-colors"
                    title="Segarkan Log"
                  >
                    <i className="fa-solid fa-arrows-rotate text-xs" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityDrawerOpen(false)}
                    className="w-7 h-7 rounded-[3px] hover:bg-[#ECEEF2] text-[#6B7280] hover:text-[#111827] flex items-center justify-center transition-colors"
                    aria-label="Tutup panel aktivitas"
                  >
                    <i className="fa-solid fa-xmark text-sm" />
                  </button>
                </div>
              </div>

              {/* Feed Content */}
              <div className="flex-1 overflow-y-auto divide-y divide-[#ECEFF2]">
                {isLoading ? (
                  <div className="py-12 text-center text-xs text-[#6B7280]">
                    <i className="fa-solid fa-circle-notch fa-spin text-base mb-2 text-[#1F2937]" />
                    <div>{t('audit.loading')}</div>
                  </div>
                ) : logs.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#6B7280]">
                    {t('audit.empty')}
                  </div>
                ) : (
                  logs.map((log) => {
                    const entry = formatAuditEntry(log, lang);
                    const isExpanded = expandedLogId === log.id;

                    return (
                      <div key={log.id} className="px-4 py-3 hover:bg-[#F7F8FA] transition-colors">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="inline-flex items-center gap-1.5 text-xs text-[#111827] font-semibold">
                            <span className={clsx('w-1.5 h-1.5 rounded-full shrink-0', entry.dot)} />
                            <span>{entry.label}</span>
                          </span>
                          <span className="text-[11px] text-[#6B7280] tabular-data shrink-0">
                            {formatDateIndo(log.createdAt, lang)}{' '}
                            {new Date(log.createdAt).toLocaleTimeString(lang === 'en' ? 'en-US' : 'id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <p className="text-xs text-[#374151] mt-0.5 leading-snug">
                          {entry.summary}
                        </p>

                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#6B7280]">
                          <span>{t('audit.byActor', { name: log.actorName })}</span>

                          {entry.changes.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                              className="text-[#374151] hover:text-[#111827] hover:underline inline-flex items-center gap-1 font-medium"
                            >
                              <span>{isExpanded ? t('audit.hideDetail') : t('audit.showDetail')}</span>
                              <i
                                className={clsx(
                                  'fa-solid fa-chevron-down text-[9px] transition-transform duration-150',
                                  isExpanded && 'rotate-180'
                                )}
                              />
                            </button>
                          )}
                        </div>

                        <AnimatePresence initial={false}>
                          {isExpanded && entry.changes.length > 0 && (
                            <ExpandablePanel>
                              <div className="mt-2 bg-[#F7F8FA] rounded-[3px] border border-[#DFE3E8] divide-y divide-[#ECEFF2] text-xs">
                                {entry.changes.map((row, idx) => (
                                  <div key={idx} className="px-2.5 py-1.5 flex items-baseline justify-between gap-3">
                                    <span className="text-[11px] text-[#6B7280] shrink-0">{row.label}</span>
                                    <div className="text-right tabular-data">
                                      {row.oldValue !== undefined && row.newValue !== undefined ? (
                                        <span className="inline-flex items-center flex-wrap justify-end gap-1.5">
                                          <span className="text-[#9CA3AF] line-through">{row.oldValue}</span>
                                          <i className="fa-solid fa-arrow-right text-[9px] text-[#9CA3AF]" />
                                          <span className="font-medium text-[#111827]">{row.newValue}</span>
                                        </span>
                                      ) : (
                                        <span className="font-medium text-[#111827]">
                                          {row.singleValue ?? row.newValue}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </ExpandablePanel>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
};
