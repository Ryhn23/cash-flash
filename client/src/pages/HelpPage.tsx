import React, { useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';
import { useAppStore } from '../store/useAppStore.js';
import { useTranslation } from '../i18n/index.js';
import { HELP_CONTENT, HelpTargetTab } from '../content/helpContent.js';
import { Button } from '../components/ui/Button.js';
import { SectionFade, ExpandablePanel } from '../utils/motion.js';

type HelpSectionTab = 'all' | 'workflow' | 'features' | 'useCases' | 'faq';

export const HelpPage: React.FC = () => {
  const { setActiveTab, user, activeGroup, brandName, organizationName } = useAppStore();
  const { t, lang } = useTranslation();
  const [section, setSection] = useState<HelpSectionTab>('all');
  const [query, setQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>('faq-1');

  const content = HELP_CONTENT[lang];
  const q = query.trim().toLowerCase();

  const filteredWorkflow = useMemo(() => {
    if (!q) return content.workflowSteps;
    return content.workflowSteps.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
    );
  }, [content.workflowSteps, q]);

  const filteredRoles = useMemo(() => {
    if (!q) return content.roleMatrix;
    return content.roleMatrix.filter(
      (row) =>
        row.role.toLowerCase().includes(q) ||
        row.scope.toLowerCase().includes(q)
    );
  }, [content.roleMatrix, q]);

  const filteredFeatures = useMemo(() => {
    if (!q) return content.features;
    return content.features.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.tip.toLowerCase().includes(q) ||
        item.steps.some((s) => s.toLowerCase().includes(q))
    );
  }, [content.features, q]);

  const filteredUseCases = useMemo(() => {
    if (!q) return content.useCases;
    return content.useCases.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.actor.toLowerCase().includes(q) ||
        item.scenario.toLowerCase().includes(q) ||
        item.outcome.toLowerCase().includes(q) ||
        item.steps.some((s) => s.toLowerCase().includes(q))
    );
  }, [content.useCases, q]);

  const filteredFaqs = useMemo(() => {
    if (!q) return content.faqs;
    return content.faqs.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q)
    );
  }, [content.faqs, q]);

  const showWorkflow = section === 'all' || section === 'workflow';
  const showFeatures = section === 'all' || section === 'features';
  const showUseCases = section === 'all' || section === 'useCases';
  const showFaq = section === 'all' || section === 'faq';

  const hasVisibleResults =
    (showWorkflow && (filteredWorkflow.length > 0 || filteredRoles.length > 0)) ||
    (showFeatures && filteredFeatures.length > 0) ||
    (showUseCases && filteredUseCases.length > 0) ||
    (showFaq && filteredFaqs.length > 0);

  const canOpenTab = (targetTab: HelpTargetTab) => {
    if (targetTab === 'admin') {
      return user?.systemRole === 'SUPER_ADMIN';
    }
    if (targetTab === 'settings') {
      return user?.systemRole === 'SUPER_ADMIN' || (!!activeGroup && activeGroup.userRole !== 'VIEWER');
    }
    return true;
  };

  const sectionTabs: { id: HelpSectionTab; label: string }[] = [
    { id: 'all', label: t('help.tabAll') },
    { id: 'workflow', label: t('help.tabWorkflow') },
    { id: 'features', label: t('help.tabFeatures') },
    { id: 'useCases', label: t('help.tabUseCases') },
    { id: 'faq', label: t('help.tabFaq') },
  ];

  const renderCheck = (allowed: boolean) =>
    allowed ? (
      <i className="fa-solid fa-check text-[#111827] text-xs" />
    ) : (
      <span className="text-[#9CA3AF]">—</span>
    );

  return (
    <div className="bg-[#F4F5F7] min-h-[calc(100vh-44px)] p-4 space-y-4">
      {/* Toolbar: Section Tabs + Search */}
      <div className="bg-white border border-[#DFE3E8] rounded-md p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
          {sectionTabs.map((tab) => {
            const isActive = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={clsx(
                  'h-9 sm:h-8 px-3 rounded text-xs font-medium transition-colors border whitespace-nowrap shrink-0',
                  isActive
                    ? 'bg-[#1F2937] text-white border-[#1F2937]'
                    : 'bg-white text-[#4B5563] border-[#DFE3E8] hover:bg-[#F7F8FA] hover:text-[#111827]'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-80">
          <i className="fa-solid fa-magnifying-glass text-[11px] text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('help.searchPlaceholder')}
            aria-label={t('help.searchPlaceholder')}
            className="w-full h-8 pl-8 pr-8 text-xs bg-white border border-[#DFE3E8] rounded text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#1F2937]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#111827] text-xs"
            >
              <i className="fa-solid fa-xmark" />
            </button>
          )}
        </div>
      </div>

      {!hasVisibleResults && (
        <div className="bg-white border border-[#DFE3E8] rounded-md p-8 text-center text-xs text-[#6B7280]">
          {t('help.noResults')}
        </div>
      )}

      <SectionFade key={section} className="space-y-4">
      {/* Section 1: Standard Workflow + Role Matrix */}
      {showWorkflow && (filteredWorkflow.length > 0 || filteredRoles.length > 0) && (
        <div className="space-y-4">
          {filteredWorkflow.length > 0 && (
            <div className="bg-white border border-[#DFE3E8] rounded-md overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-[#F7F8FA] flex items-center justify-between">
                <h2 className="label-sm font-semibold text-[#111827]">
                  {content.workflowTitle}
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#DFE3E8]">
                {filteredWorkflow.map((item) => (
                  <div key={item.step} className="p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold tracking-wider text-[#6B7280] tabular-nums">
                          STEP {item.step}
                        </span>
                      </div>
                      <h3 className="text-[13px] font-semibold text-[#111827]">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#4B5563] leading-relaxed">
                        {item.summary}
                      </p>
                    </div>
                    {canOpenTab(item.targetTab) && (
                      <div>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="fa-solid fa-arrow-up-right-from-square"
                          onClick={() => setActiveTab(item.targetTab)}
                        >
                          {t('help.openModule')}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredRoles.length > 0 && (
            <div className="bg-white border border-[#DFE3E8] rounded-md overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-[#F7F8FA]">
                <h2 className="label-sm font-semibold text-[#111827]">
                  {t('help.roleMatrixTitle')}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                      <th className="px-4 label-sm font-semibold text-[#6B7280]">
                        {content.roleHeaders.role}
                      </th>
                      <th className="px-4 label-sm font-semibold text-[#6B7280]">
                        {content.roleHeaders.scope}
                      </th>
                      <th className="px-3 label-sm font-semibold text-[#6B7280] text-center">
                        {content.roleHeaders.recordTx}
                      </th>
                      <th className="px-3 label-sm font-semibold text-[#6B7280] text-center">
                        {content.roleHeaders.approveLock}
                      </th>
                      <th className="px-3 label-sm font-semibold text-[#6B7280] text-center">
                        {content.roleHeaders.manageVault}
                      </th>
                      <th className="px-3 label-sm font-semibold text-[#6B7280] text-center">
                        {content.roleHeaders.manageSettings}
                      </th>
                      <th className="px-3 label-sm font-semibold text-[#6B7280] text-center">
                        {content.roleHeaders.manageUsers}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFE3E8]">
                    {filteredRoles.map((row) => (
                      <tr key={row.role} className="h-9 hover:bg-[#F7F8FA]/60">
                        <td className="px-4 text-xs font-semibold text-[#111827] whitespace-nowrap">
                          {row.role}
                        </td>
                        <td className="px-4 text-xs text-[#4B5563]">
                          {row.scope}
                        </td>
                        <td className="px-3 text-center">{renderCheck(row.recordTx)}</td>
                        <td className="px-3 text-center">{renderCheck(row.approveLock)}</td>
                        <td className="px-3 text-center">{renderCheck(row.manageVault)}</td>
                        <td className="px-3 text-center">{renderCheck(row.manageSettings)}</td>
                        <td className="px-3 text-center">{renderCheck(row.manageUsers)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Section 2: Feature Guides */}
      {showFeatures && filteredFeatures.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="label-sm font-semibold text-[#6B7280] uppercase">
              {t('help.tabFeatures')}
            </h2>
            <span className="text-[11px] text-[#6B7280] tabular-nums">
              {filteredFeatures.length}
            </span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {filteredFeatures.map((feat) => (
              <div
                key={feat.id}
                className="bg-white border border-[#DFE3E8] rounded-md p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <i className={`${feat.icon} text-sm text-[#4B5563] shrink-0`} aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-[#111827]">
                        {feat.title}
                      </h3>
                    </div>
                    {canOpenTab(feat.targetTab) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="fa-solid fa-arrow-up-right-from-square"
                        onClick={() => setActiveTab(feat.targetTab)}
                      >
                        {t('help.openModule')}
                      </Button>
                    )}
                  </div>

                  <p className="text-[13px] text-[#4B5563] leading-relaxed">
                    {feat.summary}
                  </p>

                  <div className="pt-1 border-t border-[#DFE3E8] space-y-1">
                    <div className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wide">
                      {t('help.stepsLabel')}
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[13px] text-[#111827]">
                      {feat.steps.map((stepText, idx) => (
                        <li key={idx} className="leading-relaxed">
                          <span className="text-[#374151]">{stepText}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#DFE3E8] text-[11px] text-[#6B7280] flex items-start gap-1.5">
                  <i className="fa-regular fa-lightbulb mt-0.5 text-[#4B5563] shrink-0" />
                  <span>{feat.tip}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Section 3: Real-World Use Cases */}
      {showUseCases && filteredUseCases.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="label-sm font-semibold text-[#6B7280] uppercase">
              {t('help.tabUseCases')}
            </h2>
            <span className="text-[11px] text-[#6B7280] tabular-nums">
              {filteredUseCases.length}
            </span>
          </div>
          <div className="space-y-3">
            {filteredUseCases.map((uc) => (
              <div
                key={uc.id}
                className="bg-white border border-[#DFE3E8] rounded-md p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-semibold text-[#111827]">
                      {uc.title}
                    </h3>
                    <p className="text-[11px] text-[#6B7280] mt-0.5">{uc.actor}</p>
                  </div>
                  {canOpenTab(uc.targetTab) && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="fa-solid fa-arrow-up-right-from-square"
                      onClick={() => setActiveTab(uc.targetTab)}
                    >
                      {t('help.openModule')}
                    </Button>
                  )}
                </div>

                <div className="text-[13px] text-[#374151]">
                  <span className="font-semibold text-[#111827]">{t('help.scenarioLabel')}: </span>
                  {uc.scenario}
                </div>

                <ol className="list-decimal list-inside space-y-1 text-[13px] text-[#374151]">
                  {uc.steps.map((s, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {s}
                    </li>
                  ))}
                </ol>

                <div className="pt-2 border-t border-[#DFE3E8] text-xs text-[#111827]">
                  <span className="font-semibold">{t('help.resultLabel')}: </span>
                  <span className="text-[#4B5563]">{uc.outcome}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Section 4: FAQ */}
      {showFaq && filteredFaqs.length > 0 && (
        <div className="bg-white border border-[#DFE3E8] rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-[#F7F8FA] flex items-center justify-between">
            <h2 className="label-sm font-semibold text-[#111827]">
              {t('help.tabFaq')}
            </h2>
            <span className="text-[11px] text-[#6B7280] tabular-nums">
              {filteredFaqs.length}
            </span>
          </div>
          <div className="divide-y divide-[#DFE3E8]">
            {filteredFaqs.map((item) => {
              const isOpen = openFaqId === item.id || Boolean(q);
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqId(isOpen && !q ? null : item.id)}
                    aria-expanded={isOpen}
                    className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#F7F8FA]/60 transition-colors"
                  >
                    <span className="text-xs font-semibold text-[#111827]">
                      {item.question}
                    </span>
                    <i
                      className={clsx(
                        'fa-solid fa-chevron-down text-[10px] text-[#6B7280] transition-transform shrink-0',
                        isOpen && 'rotate-180'
                      )}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <ExpandablePanel>
                        <div className="px-4 pb-3 text-xs text-[#4B5563] leading-relaxed">
                          {item.answer}
                        </div>
                      </ExpandablePanel>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      )}
      </SectionFade>

      <footer className="no-print border-t border-[#DFE3E8] pt-3 mt-4 text-[11px] text-[#6B7280] flex items-center justify-between gap-2 flex-wrap">
        <span className="font-medium text-[#4B5563]">
          {brandName}
          {organizationName ? ` ${t('brand.forPrefix')} ${organizationName}` : ''}
        </span>
        <span className="inline-flex items-center gap-1">
          <span>{t('footer.madePrefix')}</span>
          <i className="fa-solid fa-heart text-[10px] text-[#C92A2A]" aria-label="love" />
          <span>{t('footer.madeSuffix')}</span>
          <a
            href="https://nextray.id"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#374151] hover:text-[#111827] hover:underline transition-colors"
          >
            nextray
          </a>
        </span>
      </footer>
    </div>
  );
};
