'use client';

import { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from 'react';
import { Card, Badge, Modal } from '@/components/ui';
import { db } from '@/lib/db';
import { formatDate } from '@/lib/utils';
import { computeNameCertCountdown, NAME_CERT_VALIDITY_DAYS } from '@/lib/cooperative-deadlines';
import {
  extractPlainTextFromHtml,
  sanitizeCooperativeHtml,
  sanitizeFilename,
} from '@/lib/html-sanitize';
import {
  buildCoopDoc1HTML,
  buildCoopDoc2HTML,
  buildCoopDoc3HTML,
  buildCoopDoc4HTML,
  buildCompleteCoopDossierHTML,
  createFriendLivestockDefaults,
  GOVERNANCE_TEMPLATE_MAP,
  SECTOR_TEMPLATE_MAP,
  wrapWordDocumentHTML,
  type CoopTemplateInput,
} from '@/lib/coop-doc-templates';
import type {
  CooperativeProfile,
  CooperativeMember,
  CoopFoundingDocsConfig,
  CoopGovernanceType,
  CoopSectorPreset,
  FounderMemberItem,
} from '@/lib/types';
import {
  FileText,
  Download,
  Printer,
  Eye,
  CheckCircle2,
  FolderDown,
  Building2,
  Users,
  Copy,
  Edit3,
  ShieldCheck,
  Save,
  Plus,
  Trash2,
  AlertTriangle,
  Clock,
  Calendar,
} from 'lucide-react';

interface CoopCreationStepDef {
  id: string;
  order: number;
  title: string;
  description: string;
  legalRef: string;
}

const DEFAULT_COOP_STEPS_STATUS: Record<string, boolean> = {
  name_approval: false,
  docs_preparation: false,
  signatures_legalization: false,
  bank_deposit: false,
  local_authority: false,
  court_registry: false,
  tax_bank_activation: false,
};

interface CooperativeDocumentsProps {
  profile: CooperativeProfile;
  members: CooperativeMember[];
  onProfileUpdated?: (updated: CooperativeProfile) => void;
}

const DEFAULT_FOUNDERS: FounderMemberItem[] = [
  {
    id: 1,
    fullName: 'بلال الوادي',
    cin: 'CD916618',
    address: '[العنوان الشخصي للمسير]',
    shares: 2,
    subscribedAmount: 200,
    paidAmount: 200,
    role: 'مسير / مؤسس',
  },
  {
    id: 2,
    fullName: '[الاسم الكامل للعضو الثاني]',
    cin: '[رقم CIN الثاني]',
    address: '[العنوان الشخصي]',
    shares: 2,
    subscribedAmount: 200,
    paidAmount: 200,
    role: 'عضو مؤسس',
  },
  {
    id: 3,
    fullName: '[الاسم الكامل للعضو الثالث]',
    cin: '[رقم CIN الثالث]',
    address: '[العنوان الشخصي]',
    shares: 2,
    subscribedAmount: 200,
    paidAmount: 200,
    role: 'عضو مؤسس',
  },
  {
    id: 4,
    fullName: '[الاسم الكامل للعضو الرابع]',
    cin: '[رقم CIN الرابع]',
    address: '[العنوان الشخصي]',
    shares: 2,
    subscribedAmount: 200,
    paidAmount: 200,
    role: 'عضو مؤسس',
  },
  {
    id: 5,
    fullName: '[الاسم الكامل للعضو الخامس]',
    cin: '[رقم CIN الخامس]',
    address: '[العنوان الشخصي]',
    shares: 2,
    subscribedAmount: 200,
    paidAmount: 200,
    role: 'عضو مؤسس',
  },
];

export default function CooperativeDocuments({ profile, onProfileUpdated }: CooperativeDocumentsProps) {
  const initialCfg = profile.foundingDocsConfig || {};

  // Document Customization Form State (initialized from PostgreSQL CooperativeProfile.foundingDocsConfig)
  const [sectorPreset, setSectorPreset] = useState<CoopSectorPreset>(
    initialCfg.sectorPreset || 'poultry'
  );
  const [governanceType, setGovernanceType] = useState<CoopGovernanceType>(
    initialCfg.governanceType || 'manager'
  );
  const [isFriendDraftMode, setIsFriendDraftMode] = useState(false);
  const isFriendDraftModeRef = useRef(false);
  useEffect(() => {
    isFriendDraftModeRef.current = isFriendDraftMode;
  }, [isFriendDraftMode]);

  const [coopName, setCoopName] = useState(
    initialCfg.coopName || profile.name.replace(/^تعاونية\s*:?\s*/, '').trim() || 'مراعي الوادي'
  );
  const [nameCertRef, setNameCertRef] = useState(initialCfg.nameCertRef || '');
  const [nameCertIssueDate, setNameCertIssueDate] = useState(
    initialCfg.nameCertIssueDate || '2026-11-25'
  );
  const [sessionSecretary, setSessionSecretary] = useState(initialCfg.sessionSecretary || '');
  const [managerName, setManagerName] = useState(initialCfg.managerName || 'بلال الوادي');
  const [managerCin, setManagerCin] = useState(initialCfg.managerCin || 'CD916618');
  const [managerMandate, setManagerMandate] = useState(initialCfg.managerMandate || '3 سنوات');
  const [treasurerName, setTreasurerName] = useState(initialCfg.treasurerName || '');
  const [treasurerCin, setTreasurerCin] = useState(initialCfg.treasurerCin || '');
  const [vicePresidentName, setVicePresidentName] = useState(initialCfg.vicePresidentName || '');
  const [vicePresidentCin, setVicePresidentCin] = useState(initialCfg.vicePresidentCin || '');
  const [assemblyDate, setAssemblyDate] = useState(initialCfg.assemblyDate || '26 نونبر 2026');
  const [assemblyDay, setAssemblyDay] = useState(initialCfg.assemblyDay || 'الخميس');
  const [assemblyTimeStart, setAssemblyTimeStart] = useState(initialCfg.assemblyTimeStart || '10:00');
  const [assemblyTimeEnd, setAssemblyTimeEnd] = useState(initialCfg.assemblyTimeEnd || '12:30');
  const [cityPlace, setCityPlace] = useState(initialCfg.cityPlace || 'عين شقف');
  const [territorialScope, setTerritorialScope] = useState(
    initialCfg.territorialScope || 'إقليم مولاي يعقوب — جهة فاس-مكناس'
  );
  const [headquartersAddress, setHeadquartersAddress] = useState(
    initialCfg.headquartersAddress ||
      profile.headquarters ||
      'دوار الخرابشة الأندلس، عين الشقف، مولاي يعقوب، فاس'
  );

  // Cooperative name helpers to prevent duplicate "تعاونية"
  const cleanCoopName =
    coopName.replace(/^تعاونية\s*:?\s*/, '').trim() ||
    SECTOR_TEMPLATE_MAP[sectorPreset].draftDefaultCoopName;
  const fullCoopTitle = `تعاونية ${cleanCoopName}`;

  // Property Owner state for Document 4 (Engagement)
  const [ownerName, setOwnerName] = useState(initialCfg.ownerName || '[الاسم الكامل لصاحب العقار]');
  const [ownerCin, setOwnerCin] = useState(initialCfg.ownerCin || '[رقم البطاقة الوطنية]');
  const [ownerAddress, setOwnerAddress] = useState(
    initialCfg.ownerAddress || 'دوار الخرابشة الأندلس، عين الشقف، مولاي يعقوب، فاس'
  );
  const [ownerCapacity, setOwnerCapacity] = useState(initialCfg.ownerCapacity || 'مالك العقار');
  const [propertyRef, setPropertyRef] = useState(initialCfg.propertyRef || '');

  // Capital details
  const [shareValue, setShareValue] = useState<number>(
    initialCfg.shareValue ?? profile.shareUnitValue ?? 100
  );

  // Founders list (5 minimum required by Moroccan Law 112.12)
  const [founders, setFounders] = useState<FounderMemberItem[]>(
    Array.isArray(initialCfg.founders) && initialCfg.founders.length > 0
      ? initialCfg.founders
      : DEFAULT_FOUNDERS
  );

  // Cooperative creation steps status (true = تم, false = غير تم)
  const [creationStepsStatus, setCreationStepsStatus] = useState<Record<string, boolean>>(() => ({
    ...DEFAULT_COOP_STEPS_STATUS,
    ...(initialCfg.creationStepsStatus && typeof initialCfg.creationStepsStatus === 'object'
      ? initialCfg.creationStepsStatus
      : {}),
  }));

  function toggleCreationStep(stepId: string) {
    if (isFriendDraftModeRef.current) return;
    setCreationStepsStatus(prev => ({
      ...prev,
      [stepId]: !prev[stepId],
    }));
  }

  const totalShares = founders.reduce((acc, cur) => acc + (Number(cur.shares) || 0), 0);
  const totalCapital = founders.reduce((acc, cur) => acc + (Number(cur.subscribedAmount) || 0), 0);
  const totalPaidCapital = founders.reduce((acc, cur) => acc + (Number(cur.paidAmount) || 0), 0);

  // Legal readiness warnings (non-blocking)
  const missingPlaceholderWarnings = useMemo(() => {
    const issues: string[] = [];
    const hasBracket = (val: string) => val.includes('[') || val.includes(']') || !val.trim();
    if (hasBracket(coopName) || hasBracket(managerName) || hasBracket(managerCin)) {
      issues.push('بيانات التعاونية الأساسية أو المسير (اسم التعاونية أو المسير أو رقم CIN)');
    }
    if (!nameCertRef.trim()) {
      issues.push('رقم شهادة المصادقة على التسمية (ODCO) غير مُدخل بعد (إلزامي عند الإيداع حسب المادة 7)');
    }
    if (hasBracket(ownerName) || hasBracket(ownerCin) || !ownerAddress.trim()) {
      issues.push('بيانات صاحب العقار في الوثيقة 4 (الاسم أو رقم CIN أو العنوان)');
    }
    const incompleteFounders = founders.filter(
      f => hasBracket(f.fullName) || hasBracket(f.cin) || hasBracket(f.address)
    );
    if (incompleteFounders.length > 0) {
      issues.push(`بيانات ${incompleteFounders.length} من الأعضاء المؤسسين ما تزال تحتوي على أقواس [ ] أو حقول فارغة`);
    }
    const underPaidFounders = founders.filter(
      f => (Number(f.paidAmount) || 0) < Math.ceil((Number(f.subscribedAmount) || 0) * 0.25)
    );
    if (underPaidFounders.length > 0) {
      issues.push('القانون 112.12 يشترط تحرير ربع قيمة الحصص المكتتبة (25%) على الأقل عند التأسيس لكل عضو');
    }
    if (shareValue < 100) {
      issues.push('المادة 26 من القانون 112.12 تشترط ألا تقل القيمة الاسمية للحصة الواحدة عن 100 درهم');
    }
    if (totalCapital < 1000) {
      issues.push('الحد الأدنى القانوني لرأس المال عند التأسيس هو 1000 درهم');
    }
    return issues;
  }, [coopName, managerName, managerCin, nameCertRef, ownerName, ownerCin, ownerAddress, founders, shareValue, totalCapital]);

  // Save state
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const profileRef = useRef(profile);
  const onProfileUpdatedRef = useRef(onProfileUpdated);

  useEffect(() => {
    profileRef.current = profile;
    onProfileUpdatedRef.current = onProfileUpdated;
  }, [profile, onProfileUpdated]);

  // Modal State
  const [previewDoc, setPreviewDoc] = useState<{ id: string; title: string; html: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [tickNow, setTickNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setTickNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const nameCertCountdown = useMemo(
    () => (mounted ? computeNameCertCountdown(nameCertIssueDate, tickNow) : null),
    [mounted, nameCertIssueDate, tickNow]
  );

  const currentConfig = useMemo<CoopFoundingDocsConfig>(
    () => ({
      sectorPreset,
      governanceType,
      coopName,
      nameCertRef,
      nameCertIssueDate,
      sessionSecretary,
      managerName,
      managerCin,
      managerMandate,
      treasurerName,
      treasurerCin,
      vicePresidentName,
      vicePresidentCin,
      assemblyDate,
      assemblyDay,
      assemblyTimeStart,
      assemblyTimeEnd,
      cityPlace,
      territorialScope,
      headquartersAddress,
      ownerName,
      ownerCin,
      ownerAddress,
      ownerCapacity,
      propertyRef,
      totalCapital,
      totalShares,
      shareValue,
      founders,
      creationStepsStatus,
    }),
    [
      sectorPreset,
      governanceType,
      coopName,
      nameCertRef,
      nameCertIssueDate,
      sessionSecretary,
      managerName,
      managerCin,
      managerMandate,
      treasurerName,
      treasurerCin,
      vicePresidentName,
      vicePresidentCin,
      assemblyDate,
      assemblyDay,
      assemblyTimeStart,
      assemblyTimeEnd,
      cityPlace,
      territorialScope,
      headquartersAddress,
      ownerName,
      ownerCin,
      ownerAddress,
      ownerCapacity,
      propertyRef,
      totalCapital,
      totalShares,
      shareValue,
      founders,
      creationStepsStatus,
    ]
  );

  const serializedConfig = useMemo(() => JSON.stringify(currentConfig), [currentConfig]);
  const lastSavedJsonRef = useRef<string | null>(null);
  const ownDraftSnapshotRef = useRef<CoopFoundingDocsConfig | null>(null);

  const persistFoundingDocs = useCallback(async (configToSave: CoopFoundingDocsConfig) => {
    if (isFriendDraftModeRef.current) return;
    const json = JSON.stringify(configToSave);
    setSaveStatus('saving');
    try {
      const latest = profileRef.current;
      lastSavedJsonRef.current = json;
      if (latest.id) {
        await db.cooperativeProfile.update(latest.id, { foundingDocsConfig: configToSave });
        onProfileUpdatedRef.current?.({ ...latest, foundingDocsConfig: configToSave });
      } else {
        const { id: _ignored, ...rest } = latest;
        void _ignored;
        const newId = await db.cooperativeProfile.add({
          ...rest,
          foundingDocsConfig: configToSave,
        });
        onProfileUpdatedRef.current?.({
          ...latest,
          id: newId || undefined,
          foundingDocsConfig: configToSave,
        });
      }
      setSaveStatus('saved');
    } catch (err) {
      lastSavedJsonRef.current = null;
      console.error('Failed to save founding members config:', err);
      setSaveStatus('error');
    }
  }, []);

  function applyConfigToForm(cfg: CoopFoundingDocsConfig) {
    const latestProfile = profileRef.current;
    setSectorPreset(cfg.sectorPreset || 'poultry');
    setGovernanceType(cfg.governanceType || 'manager');
    setCoopName(
      cfg.coopName || latestProfile.name.replace(/^تعاونية\s*:?\s*/, '').trim() || 'مراعي الوادي'
    );
    setNameCertRef(cfg.nameCertRef || '');
    setNameCertIssueDate(cfg.nameCertIssueDate || '2026-11-25');
    setSessionSecretary(cfg.sessionSecretary || '');
    setManagerName(cfg.managerName || 'بلال الوادي');
    setManagerCin(cfg.managerCin || 'CD916618');
    setManagerMandate(cfg.managerMandate || '3 سنوات');
    setTreasurerName(cfg.treasurerName || '');
    setTreasurerCin(cfg.treasurerCin || '');
    setVicePresidentName(cfg.vicePresidentName || '');
    setVicePresidentCin(cfg.vicePresidentCin || '');
    setAssemblyDate(cfg.assemblyDate || '26 نونبر 2026');
    setAssemblyDay(cfg.assemblyDay || 'الخميس');
    setAssemblyTimeStart(cfg.assemblyTimeStart || '10:00');
    setAssemblyTimeEnd(cfg.assemblyTimeEnd || '12:30');
    setCityPlace(cfg.cityPlace || 'عين شقف');
    setTerritorialScope(cfg.territorialScope || 'إقليم مولاي يعقوب — جهة فاس-مكناس');
    setHeadquartersAddress(
      cfg.headquartersAddress ||
        latestProfile.headquarters ||
        'دوار الخرابشة الأندلس، عين الشقف، مولاي يعقوب، فاس'
    );
    setOwnerName(cfg.ownerName || '[الاسم الكامل لصاحب العقار]');
    setOwnerCin(cfg.ownerCin || '[رقم البطاقة الوطنية]');
    setOwnerAddress(cfg.ownerAddress || 'دوار الخرابشة الأندلس، عين الشقف، مولاي يعقوب، فاس');
    setOwnerCapacity(cfg.ownerCapacity || 'مالك العقار');
    setPropertyRef(cfg.propertyRef || '');
    setShareValue(cfg.shareValue ?? latestProfile.shareUnitValue ?? 100);
    setFounders(
      Array.isArray(cfg.founders) && cfg.founders.length > 0 ? cfg.founders : DEFAULT_FOUNDERS
    );
  }

  function enterLivestockFriendMode() {
    if (!isFriendDraftModeRef.current) {
      ownDraftSnapshotRef.current = currentConfig;
    }
    const defaults = createFriendLivestockDefaults(100);
    isFriendDraftModeRef.current = true;
    setIsFriendDraftMode(true);
    setSectorPreset('livestock');
    setGovernanceType(defaults.governanceType || 'board');
    setCoopName(defaults.coopName);
    setNameCertRef(defaults.nameCertRef || '');
    setNameCertIssueDate(defaults.nameCertIssueDate || '2026-11-11');
    setSessionSecretary(defaults.sessionSecretary || '');
    setManagerName(defaults.managerName);
    setManagerCin(defaults.managerCin);
    setManagerMandate(defaults.managerMandate);
    setTreasurerName(defaults.treasurerName || '');
    setTreasurerCin(defaults.treasurerCin || '');
    setVicePresidentName(defaults.vicePresidentName || '');
    setVicePresidentCin(defaults.vicePresidentCin || '');
    setAssemblyDate(defaults.assemblyDate);
    setAssemblyDay(defaults.assemblyDay);
    setAssemblyTimeStart(defaults.assemblyTimeStart);
    setAssemblyTimeEnd(defaults.assemblyTimeEnd);
    setCityPlace(defaults.cityPlace);
    setTerritorialScope(defaults.territorialScope);
    setHeadquartersAddress(defaults.headquartersAddress);
    setOwnerName(defaults.ownerName);
    setOwnerCin(defaults.ownerCin);
    setOwnerAddress(defaults.ownerAddress);
    setOwnerCapacity(defaults.ownerCapacity);
    setPropertyRef(defaults.propertyRef || '');
    setShareValue(defaults.shareValue);
    setFounders(defaults.founders);
    setSaveStatus('idle');
  }

  function exitFriendDraftMode() {
    const snap = ownDraftSnapshotRef.current || profileRef.current.foundingDocsConfig || {};
    applyConfigToForm(snap);
    isFriendDraftModeRef.current = false;
    setIsFriendDraftMode(false);
    setSaveStatus('idle');
  }

  // حفظ تلقائي فقط عند تغيّر القيم فعلياً مقارنة بآخر نسخة محفوظة، وبعد توقف الكتابة بـ 1000ms
  // مع تعطيل الحفظ التلقائي كلياً أثناء وضع مسودة الصديق لحماية بيانات التعاونية الأصلية
  useEffect(() => {
    if (isFriendDraftMode) return;
    if (lastSavedJsonRef.current === null) {
      lastSavedJsonRef.current = serializedConfig;
      return;
    }
    if (serializedConfig === lastSavedJsonRef.current) return;

    const timer = setTimeout(() => {
      void persistFoundingDocs(currentConfig);
    }, 1000);
    return () => clearTimeout(timer);
  }, [serializedConfig, currentConfig, persistFoundingDocs, isFriendDraftMode]);

  function updateFounder(id: number, field: keyof FounderMemberItem, value: string | number) {
    setFounders(prev =>
      prev.map(f => {
        if (f.id === id) {
          const updated = { ...f, [field]: value };
          if (field === 'shares') {
            const sh = Math.max(1, Math.floor(Number(value) || 1));
            updated.shares = sh;
            updated.subscribedAmount = sh * shareValue;
            updated.paidAmount = sh * shareValue;
          } else if (field === 'paidAmount') {
            const rawPaid = Number(value);
            updated.paidAmount = Number.isFinite(rawPaid)
              ? Math.max(0, Math.min(updated.subscribedAmount, rawPaid))
              : 0;
          }
          return updated;
        }
        return f;
      })
    );
  }

  function updateShareValue(rawValue: number) {
    const nextShare = Math.max(100, Math.round(Number(rawValue) || 100));
    setShareValue(nextShare);
    setFounders(prev =>
      prev.map(f => {
        const sh = Math.max(1, Number(f.shares) || 1);
        const nextSubscribed = sh * nextShare;
        const wasFullyPaid = f.paidAmount >= f.subscribedAmount;
        return {
          ...f,
          subscribedAmount: nextSubscribed,
          paidAmount: wasFullyPaid ? nextSubscribed : Math.min(nextSubscribed, Number(f.paidAmount) || 0),
        };
      })
    );
  }

  function addFounderRow() {
    setFounders(prev => {
      const nextId = prev.length > 0 ? Math.max(...prev.map(f => f.id)) + 1 : 1;
      return [
        ...prev,
        {
          id: nextId,
          fullName: `[الاسم الكامل للعضو ${nextId}]`,
          cin: `[رقم CIN ${nextId}]`,
          address: '[العنوان الشخصي]',
          shares: 1,
          subscribedAmount: shareValue,
          paidAmount: shareValue,
          role: 'عضو مؤسس',
        },
      ];
    });
  }

  function removeFounderRow(id: number) {
    setFounders(prev => {
      if (prev.length <= 5) return prev;
      return prev.filter(f => f.id !== id);
    });
  }

  // --- Document HTML Generators (delegated to typed Law 112.12 templates) ---
  const templateInput = useMemo<CoopTemplateInput>(
    () => ({
      sectorPreset,
      governanceType,
      coopName: cleanCoopName,
      nameCertRef,
      sessionSecretary,
      managerName,
      managerCin,
      managerMandate,
      treasurerName,
      treasurerCin,
      vicePresidentName,
      vicePresidentCin,
      assemblyDate,
      assemblyDay,
      assemblyTimeStart,
      assemblyTimeEnd,
      cityPlace,
      territorialScope,
      headquartersAddress,
      ownerName,
      ownerCin,
      ownerAddress,
      ownerCapacity,
      propertyRef,
      shareValue,
      founders,
    }),
    [
      sectorPreset,
      governanceType,
      cleanCoopName,
      nameCertRef,
      sessionSecretary,
      managerName,
      managerCin,
      managerMandate,
      treasurerName,
      treasurerCin,
      vicePresidentName,
      vicePresidentCin,
      assemblyDate,
      assemblyDay,
      assemblyTimeStart,
      assemblyTimeEnd,
      cityPlace,
      territorialScope,
      headquartersAddress,
      ownerName,
      ownerCin,
      ownerAddress,
      ownerCapacity,
      propertyRef,
      shareValue,
      founders,
    ]
  );

  const generateDoc1HTML = () => buildCoopDoc1HTML(templateInput);
  const generateDoc2HTML = () => buildCoopDoc2HTML(templateInput);
  const generateDoc3HTML = () => buildCoopDoc3HTML(templateInput);
  const generateDoc4HTML = () => buildCoopDoc4HTML(templateInput);
  const generateCompleteDossierHTML = () => buildCompleteCoopDossierHTML(templateInput);

  // --- Handlers: Word Download (.doc) ---
  function downloadAsWord(filename: string, title: string, htmlBody: string) {
    const safeBody = sanitizeCooperativeHtml(htmlBody);
    const fullHtml = wrapWordDocumentHTML(title, safeBody);

    const blob = new Blob([fullHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${sanitizeFilename(filename)}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // --- Handlers: Print / PDF Export ---
  function printDocument(title: string, htmlBody: string) {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    const pDoc = printWindow.document;
    pDoc.documentElement.setAttribute('dir', 'rtl');
    pDoc.documentElement.setAttribute('lang', 'ar');
    pDoc.title = title;

    const style = pDoc.createElement('style');
    style.textContent = `
      @page { size: A4; margin: 12mm 13mm; }
      body {
        font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
        direction: rtl;
        text-align: right;
        line-height: 1.5;
        color: #0f172a;
        background: white;
        padding: 0;
        margin: 0;
      }
      table { width: 100%; border-collapse: collapse; margin: 8px 0; }
      th, td { border: 1px solid #475569; padding: 4px 6px; text-align: right; }
      .layout-table, .layout-table td { border: none !important; padding: 2px 4px !important; }
      .doc3-single-page { page-break-inside: avoid; break-inside: avoid; }
      @media print {
        body { padding: 0; margin: 0; }
        .no-print { display: none !important; }
      }
    `;
    pDoc.head.appendChild(style);

    const safeBody = sanitizeCooperativeHtml(htmlBody);
    const parsed = new DOMParser().parseFromString(safeBody, 'text/html');
    Array.from(parsed.body.childNodes).forEach((node) => {
      pDoc.body.appendChild(pDoc.adoptNode(node));
    });

    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 300);
  }

  // Copy text helper
  function copyTextToClipboard(id: string, text: string) {
    const plainText = extractPlainTextFromHtml(text);
    navigator.clipboard.writeText(plainText);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  }

  const staticBasePath =
    sectorPreset === 'livestock' ? '/documents/cooperative-livestock' : '/documents/cooperative';
  const staticCombinedDoc =
    sectorPreset === 'livestock'
      ? '/documents/cooperative-livestock/الملف-القانوني-الكامل-تعاونية-تربية-المواشي.doc'
      : '/documents/cooperative/ملف-تأسيس-تعاونية-مراعي-الوادي-الكامل.doc';

  // Documents list configuration
  const documentsList = [
    {
      id: 'doc1',
      title: 'محضر الجمع العام التأسيسي',
      subTitle: 'Procès-Verbal de l’Assemblée Générale Constitutive',
      description: 'إثبات انعقاد الجمع العام، المصادقة على النظام الأساسي، وتعيين المسير وتفويضه للتسجيل.',
      requiredCopies: '5 نسخ أصلية مصادق عليها',
      badgeColor: 'blue',
      icon: FileText,
      getHtml: generateDoc1HTML,
      filename: `01-محضر-الجمع-العام-التأسيسي-${cleanCoopName.replace(/\s+/g, '-')}`,
      staticDoc: `${staticBasePath}/01-محضر-الجمع-العام-التأسيسي.doc`,
    },
    {
      id: 'doc2',
      title: 'النظام الأساسي للتعاونية',
      subTitle: 'Statuts de la Coopérative (Loi 112.12)',
      description: 'الدستور القانوني الكامل (35 مادة في 8 أبواب وفق نموذج ODCO والقانون 112.12): التأسيس، رأس المال القابل للتغيير، الحقوق والجزاءات، الجموع العامة، التسيير، الرقابة، الفائض، والتصفية.',
      requiredCopies: '5 نسخ أصلية مصادق عليها',
      badgeColor: 'emerald',
      icon: ShieldCheck,
      getHtml: generateDoc2HTML,
      filename: `02-النظام-الأساسي-${cleanCoopName.replace(/\s+/g, '-')}`,
      staticDoc: `${staticBasePath}/02-النظام-الأساسي-للتعاونية.doc`,
    },
    {
      id: 'doc3',
      title: 'لائحة الأعضاء المؤسسين والمكتتبين',
      subTitle: 'Liste des Souscripteurs au Capital',
      description: `جدول رأس المال (${totalCapital} درهم — محرر ${totalPaidCapital} درهم)، توزيع الحصص (${totalShares} حصة × ${shareValue} درهم)، نوع الحصص النقدية، البيانات التمهيدية لـ ODCO وإشهاد المسير.`,
      requiredCopies: '5 نسخ أصلية مصادق عليها',
      badgeColor: 'purple',
      icon: Users,
      getHtml: generateDoc3HTML,
      filename: `03-لائحة-المؤسسين-والمكتتبين-${cleanCoopName.replace(/\s+/g, '-')}`,
      staticDoc: `${staticBasePath}/03-لائحة-المؤسسين-والمكتتبين.doc`,
    },
    {
      id: 'doc4',
      title: 'التزام بوضع مقر رهن الإشارة',
      subTitle: 'Engagement de Mise à Disposition du Local',
      description: 'التزام مجاني رسمي (أبيض وأسود بدون جداول) يحدد صفة المصرح، الممثل القانوني للتعاونية، الغرض الإداري والضريبي، والمدة للإدلاء به لدى السلطات وODCO والمحكمة والضرائب.',
      requiredCopies: '5 نسخ مصادق عليها',
      badgeColor: 'amber',
      icon: Building2,
      getHtml: generateDoc4HTML,
      filename: `04-التزام-بوضع-مقر-رهن-الإشارة-${cleanCoopName.replace(/\s+/g, '-')}`,
      staticDoc: `${staticBasePath}/04-التزام-بوضع-مقر-رهن-الإشارة.doc`,
    },
  ];

  return (
    <div className="space-y-6">
      {isFriendDraftMode && (
        <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-2.5 text-emerald-950">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm leading-relaxed">
              <p className="font-black">وضع المسودة الآمنة لصديق: تعاونية تربية المواشي (بدون حفظ في قاعدة البيانات)</p>
              <p className="text-emerald-800 mt-0.5">
                أي بيانات تكتبها هنا تنعكس مباشرة في المعاينة وتحميل ملفات Word/PDF لصديقك، دون أن تغيّر شيئاً في ملف تعاونيتك «مراعي الوادي».
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={exitFriendDraftMode}
            className="shrink-0 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs transition shadow-sm"
          >
            العودة إلى ملف تعاونيتي (مراعي الوادي)
          </button>
        </div>
      )}

      {/* Top Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-6 shadow-lg">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="p-2 bg-blue-500/20 rounded-lg text-blue-300">
                <FolderDown className="w-6 h-6" />
              </span>
              <h2 className="text-xl md:text-2xl font-black">الملف القانوني لتأسيس التعاونية (القانون 112.12)</h2>
              <Badge color="blue">4 ملفات رسمية</Badge>
            </div>
            <p className="text-sm text-blue-100/80 max-w-2xl leading-relaxed">
              جميع الوثائق القانونية المطلوبة لتأسيس <strong>{fullCoopTitle}</strong> ({SECTOR_TEMPLATE_MAP[sectorPreset].label}) مفصولة وجاهزة للتحميل الفوري
              بصيغة <strong>Word (.doc)</strong> قابلة للتعديل أو <strong>للطباعة الرسمية المباشرة (PDF)</strong> في 5 نسخ لكل وثيقة.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isFriendDraftMode ? (
              <button
                type="button"
                onClick={enterLivestockFriendMode}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition border border-emerald-300/30 shadow-sm"
                title="توليد قوالب تربية المواشي لصديق دون تعديل بيانات تعاونيتك"
              >
                <Users className="w-4 h-4 text-emerald-100" />
                إعداد ملف تربية المواشي لصديق (مسودة آمنة)
              </button>
            ) : (
              <button
                type="button"
                onClick={exitFriendDraftMode}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition shadow-sm"
              >
                العودة إلى ملف «مراعي الوادي»
              </button>
            )}
            <a
              href={staticCombinedDoc}
              download
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-indigo-700/80 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition border border-indigo-400/30 shadow-sm"
              title="تحميل القالب الجاهز بصيغة Word"
            >
              <FolderDown className="w-4 h-4 text-indigo-200" />
              {sectorPreset === 'livestock' ? 'قالب المواشي الجاهز (.doc)' : 'القالب الأصلي (.doc)'}
            </a>
            <button
              onClick={() =>
                downloadAsWord(
                  `ملف-تأسيس-كامل-${cleanCoopName.replace(/\s+/g, '-')}`,
                  `ملف تأسيس ${fullCoopTitle} الكامل`,
                  generateCompleteDossierHTML()
                )
              }
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-500 hover:bg-blue-600 text-white font-bold rounded-xl text-sm transition shadow-sm"
            >
              <Download className="w-4 h-4" />
              تحميل الملف الكامل (Word)
            </button>
            <button
              onClick={() =>
                printDocument(`ملف تأسيس ${fullCoopTitle} الكامل`, generateCompleteDossierHTML())
              }
              className="flex items-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold rounded-xl text-sm transition"
            >
              <Printer className="w-4 h-4" />
              طباعة الملف الشامل (PDF)
            </button>
          </div>
        </div>
      </div>

      {/* Fast Customizer Accordion / Card */}
      <Card className="p-5 border-blue-100 bg-gradient-to-br from-blue-50/50 to-white">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Edit3 className="w-5 h-5 text-blue-600" />
            <h3 className="font-bold text-slate-800 text-base">تخصيص بيانات وثائق التأسيس قبل الطباعة والتحميل</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isFriendDraftMode ? (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-3 py-1.5 rounded-lg">
                وضع مسودة الصديق — بدون حفظ في قاعدة البيانات
              </span>
            ) : (
              <>
                <span className="text-xs text-slate-500">التعديلات تنعكس فوراً وتُحفظ تلقائياً</span>
                <button
                  type="button"
                  onClick={() => void persistFoundingDocs(currentConfig)}
                  disabled={saveStatus === 'saving'}
                  className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saveStatus === 'saving' ? 'جاري الحفظ...' : 'حفظ الآن'}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">
              قطاع ونشاط التعاونية (يُخصّص المواد 1 و5 و13 و32 تلقائياً)
            </label>
            <select
              value={sectorPreset}
              onChange={e => setSectorPreset(e.target.value as CoopSectorPreset)}
              className="w-full px-3 py-2 border border-blue-200 rounded-lg bg-white font-bold text-slate-800 focus:ring-2 focus:ring-blue-500"
            >
              {(Object.keys(SECTOR_TEMPLATE_MAP) as CoopSectorPreset[]).map(key => (
                <option key={key} value={key}>
                  {SECTOR_TEMPLATE_MAP[key].label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">
              نظام التسيير والإدارة (يُخصّص المحضر والباب الخامس 24–27)
            </label>
            <select
              value={governanceType}
              onChange={e => setGovernanceType(e.target.value as CoopGovernanceType)}
              className="w-full px-3 py-2 border border-blue-200 rounded-lg bg-white font-bold text-slate-800 focus:ring-2 focus:ring-blue-500"
            >
              {(Object.keys(GOVERNANCE_TEMPLATE_MAP) as CoopGovernanceType[]).map(key => (
                <option key={key} value={key}>
                  {GOVERNANCE_TEMPLATE_MAP[key].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">اسم التعاونية</label>
            <input
              type="text"
              value={coopName}
              onChange={e => setCoopName(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {governanceType === 'board' ? 'رئيس التعاونية (رئيس مجلس الإدارة)' : 'المسير القانوني المعين'}
            </label>
            <input
              type="text"
              value={managerName}
              onChange={e => setManagerName(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {governanceType === 'board' ? 'رقم بطاقة الرئيس (CIN)' : 'رقم بطاقة المسير (CIN)'}
            </label>
            <input
              type="text"
              value={managerCin}
              onChange={e => setManagerCin(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {governanceType === 'board'
                ? 'مدة انتداب مجلس الإدارة (أقصاها 3 سنوات)'
                : 'مدة انتداب المسير (أقصاها 3 سنوات)'}
            </label>
            <input
              type="text"
              value={managerMandate}
              onChange={e => setManagerMandate(e.target.value)}
              placeholder="مثال: 3 سنوات"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          {governanceType === 'board' && (
            <>
              <div>
                <label className="block font-bold text-slate-700 mb-1">أمين المال (للتوقيع البنكي)</label>
                <input
                  type="text"
                  value={treasurerName}
                  onChange={e => setTreasurerName(e.target.value)}
                  placeholder="الاسم الكامل لأمين المال"
                  className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">رقم بطاقة أمين المال (CIN)</label>
                <input
                  type="text"
                  value={treasurerCin}
                  onChange={e => setTreasurerCin(e.target.value)}
                  placeholder="رقم CIN أمين المال"
                  className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">نائب الرئيس</label>
                <input
                  type="text"
                  value={vicePresidentName}
                  onChange={e => setVicePresidentName(e.target.value)}
                  placeholder="الاسم الكامل لنائب الرئيس"
                  className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
                />
              </div>
            </>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              قيمة الحصة (د.م) — رأس المال: {totalCapital.toLocaleString()} د.م
            </label>
            <input
              type="number"
              min={100}
              step={10}
              value={shareValue}
              onChange={e => updateShareValue(Number(e.target.value))}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">يوم وتاريخ الجمع العام</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={assemblyDay}
                onChange={e => setAssemblyDay(e.target.value)}
                placeholder="اليوم"
                className="w-1/3 px-2.5 py-2 border rounded-lg bg-white font-semibold text-slate-800"
              />
              <input
                type="text"
                value={assemblyDate}
                onChange={e => setAssemblyDate(e.target.value)}
                placeholder="التاريخ"
                className="w-2/3 px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">ساعة الجلسة ومكان التحرير</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={assemblyTimeStart}
                onChange={e => setAssemblyTimeStart(e.target.value)}
                placeholder="البداية"
                title="ساعة بداية الجمع"
                className="w-1/4 px-2 py-2 border rounded-lg bg-white text-center font-semibold text-slate-800"
              />
              <input
                type="text"
                value={assemblyTimeEnd}
                onChange={e => setAssemblyTimeEnd(e.target.value)}
                placeholder="النهاية"
                title="ساعة رفع الجلسة"
                className="w-1/4 px-2 py-2 border rounded-lg bg-white text-center font-semibold text-slate-800"
              />
              <input
                type="text"
                value={cityPlace}
                onChange={e => setCityPlace(e.target.value)}
                placeholder="المدينة / الجماعة"
                className="w-1/2 px-2.5 py-2 border rounded-lg bg-white font-semibold text-slate-800"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">الدائرة الترابية للتعاونية (المادة 5 من القانون 112.12)</label>
            <input
              type="text"
              value={territorialScope}
              onChange={e => setTerritorialScope(e.target.value)}
              placeholder="مثال: إقليم مولاي يعقوب — جهة فاس-مكناس"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">العنوان الكامل للمقر الاجتماعي للتعاونية</label>
            <input
              type="text"
              value={headquartersAddress}
              onChange={e => setHeadquartersAddress(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">صاحب العقار (للوثيقة 4: التزام المقر)</label>
            <input
              type="text"
              value={ownerName}
              onChange={e => setOwnerName(e.target.value)}
              placeholder="اسم صاحب العقار أو الضيعة"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">رقم CIN لصاحب العقار</label>
            <input
              type="text"
              value={ownerCin}
              onChange={e => setOwnerCin(e.target.value)}
              placeholder="CIN صاحب العقار"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">عنوان سكنى صاحب العقار (الوثيقة 4)</label>
            <input
              type="text"
              value={ownerAddress}
              onChange={e => setOwnerAddress(e.target.value)}
              placeholder="العنوان الشخصي لصاحب العقار"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">صفة المصرّح في العقار (للوثيقة 4)</label>
            <select
              value={ownerCapacity}
              onChange={e => setOwnerCapacity(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            >
              <option value="مالك العقار">مالك العقار</option>
              <option value="حائز ومتصرف شرعي في العقار">حائز ومتصرف شرعي في العقار</option>
              <option value="وريث ومفوض عن الورثة">وريث ومفوض عن الورثة</option>
              <option value="مكتري مأذون له بالتوطين">مكتري مأذون له بالتوطين</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">مرجع العقار / الرسم العقاري (اختياري للوثيقة 4)</label>
            <input
              type="text"
              value={propertyRef}
              onChange={e => setPropertyRef(e.target.value)}
              placeholder="مثال: رسم عقاري أو شهادة إدارية"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">كاتب محضر الجلسة (للوثيقة 1 — اختياري)</label>
            <input
              type="text"
              value={sessionSecretary}
              onChange={e => setSessionSecretary(e.target.value)}
              placeholder="يُؤخذ تلقائياً من المؤسس الثاني إن تُرك فارغاً"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">رقم شهادة التسمية ODCO (اختياري)</label>
            <input
              type="text"
              value={nameCertRef}
              onChange={e => setNameCertRef(e.target.value)}
              placeholder="مرجع شهادة التسمية المسبقة"
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">تاريخ استلام خطاب التسمية (مهلة {NAME_CERT_VALIDITY_DAYS} يوماً)</label>
            <input
              type="date"
              value={nameCertIssueDate}
              onChange={e => setNameCertIssueDate(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>
        </div>
      </Card>

      {missingPlaceholderWarnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold mb-1">تنبيه قبل الطباعة والمصادقة القانونية:</p>
            <ul className="list-disc list-inside space-y-0.5 text-amber-800">
              {missingPlaceholderWarnings.map(msg => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* The 4 Separate Documents Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {documentsList.map((doc, idx) => {
          const htmlContent = doc.getHtml();

          return (
            <Card key={doc.id} className="p-5 flex flex-col justify-between hover:shadow-md transition border-slate-200">
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-black text-sm">
                      {idx + 1}
                    </span>
                    <div>
                      <h3 className="font-black text-slate-800 text-base">{doc.title}</h3>
                      <p className="text-xs text-slate-400 font-sans">{doc.subTitle}</p>
                    </div>
                  </div>
                  <Badge color="blue">{doc.requiredCopies}</Badge>
                </div>

                <p className="text-xs text-slate-600 mb-2 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  {doc.description}
                </p>
                <div className="flex items-center justify-between text-[11px] mb-3">
                  <span className="text-slate-400">صيغة الملف: Word (.doc) + PDF</span>
                  <a
                    href={doc.staticDoc}
                    download
                    className="text-blue-600 hover:text-blue-800 font-bold hover:underline flex items-center gap-1"
                  >
                    <FolderDown className="w-3 h-3" />
                    تحميل القالب الأصلي (.doc)
                  </a>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    onClick={() => setPreviewDoc({ id: doc.id, title: doc.title, html: htmlContent })}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 transition"
                  >
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    معاينة
                  </button>
                  <button
                    onClick={() => copyTextToClipboard(doc.id, htmlContent)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-xs hover:bg-slate-50 transition"
                    title="نسخ نص الوثيقة"
                  >
                    {copiedId === doc.id ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === doc.id ? 'تم النسخ' : 'نسخ'}
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => downloadAsWord(doc.filename, doc.title, htmlContent)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition shadow-sm"
                  >
                    <Download className="w-3.5 h-3.5" />
                    تحميل Word (.doc)
                  </button>
                  <button
                    onClick={() => printDocument(doc.title, htmlContent)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    طباعة / PDF
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Founders Table Customization & Details */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-600" />
            <h3 className="font-bold text-slate-800 text-base">
              لائحة الأعضاء المؤسسين الـ {founders.length} (المكتتبين في رأس المال: {totalCapital} درهم)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {saveStatus === 'saving' && (
              <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
                جاري الحفظ تلقائياً...
              </span>
            )}
            {saveStatus === 'saved' && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                تم الحفظ في قاعدة البيانات
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="text-xs font-bold text-red-700 bg-red-50 px-2.5 py-1 rounded-full">
                ❌ تعذر الحفظ في قاعدة البيانات
              </span>
            )}
            <Badge color="purple">القانون 112.12 يشترط 5 مؤسسين كحد أدنى</Badge>
            <button
              type="button"
              onClick={addFounderRow}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-lg text-xs font-bold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة مؤسس
            </button>
            <button
              type="button"
              onClick={() => void persistFoundingDocs(currentConfig)}
              disabled={saveStatus === 'saving' || isFriendDraftMode}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              {isFriendDraftMode ? 'وضع المسودة (بدون حفظ)' : 'حفظ اللائحة في قاعدة البيانات'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="p-2.5 w-12 text-center">ر.ت</th>
                <th className="p-2.5 min-w-[170px]">الاسم الكامل</th>
                <th className="p-2.5 w-28 text-center">رقم البطاقة (CIN)</th>
                <th className="p-2.5 min-w-[320px]">العنوان الشخصي</th>
                <th className="p-2.5 w-20 text-center">عدد الحصص</th>
                <th className="p-2.5 w-24 text-center">المكتتب (د.م)</th>
                <th className="p-2.5 w-24 text-center">المحرر (د.م)</th>
                <th className="p-2.5 min-w-[130px]">الصفة</th>
                {founders.length > 5 && <th className="p-2.5 w-10 text-center">حذف</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {founders.map((f, idx) => (
                <tr key={f.id} className="hover:bg-slate-50/60">
                  <td className="p-2.5 text-center font-bold text-slate-500">{idx + 1}</td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={f.fullName}
                      onChange={e => updateFounder(f.id, 'fullName', e.target.value)}
                      className="w-full min-w-[160px] px-2 py-1 border rounded bg-white font-semibold text-slate-800"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={f.cin}
                      onChange={e => updateFounder(f.id, 'cin', e.target.value)}
                      className="w-28 px-2 py-1 border rounded bg-white text-center font-mono"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={f.address}
                      title={f.address}
                      onChange={e => updateFounder(f.id, 'address', e.target.value)}
                      className="w-full min-w-[310px] px-2.5 py-1 border rounded bg-white text-slate-700"
                    />
                  </td>
                  <td className="p-2 text-center">
                    <input
                      type="number"
                      min={1}
                      value={f.shares}
                      onChange={e => updateFounder(f.id, 'shares', e.target.value)}
                      className="w-16 px-2 py-1 border rounded bg-white text-center font-bold text-blue-700"
                    />
                  </td>
                  <td className="p-2.5 text-center font-bold text-slate-800">{f.subscribedAmount} د.م</td>
                  <td className="p-2 text-center">
                    <input
                      type="number"
                      min={0}
                      max={f.subscribedAmount}
                      value={f.paidAmount}
                      onChange={e => updateFounder(f.id, 'paidAmount', e.target.value)}
                      className={`w-20 px-2 py-1 border rounded bg-white text-center font-bold ${
                        (Number(f.paidAmount) || 0) < Math.ceil((Number(f.subscribedAmount) || 0) * 0.25)
                          ? 'border-amber-400 text-amber-700 bg-amber-50'
                          : 'text-emerald-700'
                      }`}
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={f.role}
                      onChange={e => updateFounder(f.id, 'role', e.target.value)}
                      className="w-full px-2 py-1 border rounded bg-white text-slate-700 text-xs"
                    />
                  </td>
                  {founders.length > 5 && (
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => removeFounderRow(f.id)}
                        title="حذف العضو"
                        className="p-1 text-slate-400 hover:text-red-600 rounded transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-100 font-black text-slate-800 border-t border-slate-300">
              <tr>
                <td colSpan={4} className="p-2.5 text-center">
                  المجموع العام
                </td>
                <td className="p-2.5 text-center text-blue-700">
                  {totalShares} حصة
                </td>
                <td className="p-2.5 text-center text-slate-900">
                  {totalCapital} د.م
                </td>
                <td className="p-2.5 text-center text-emerald-800">
                  {totalPaidCapital} د.م
                </td>
                <td></td>
                {founders.length > 5 && <td></td>}
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      {/* Interactive Moroccan Law 112.12 Cooperative Creation Steps */}
      {(() => {
        const creationSteps: CoopCreationStepDef[] = [
          {
            id: 'name_approval',
            order: 1,
            title: 'طلب شهادة المصادقة على التسمية (ODCO)',
            description: nameCertRef.trim()
              ? `حجز اسم التعاونية لدى مكتب تنمية التعاون — المرجع المسجل: ${nameCertRef.trim()}.`
              : 'تقديم طلب التسمية لدى مكتب تنمية التعاون (أو عبر المنصة الإلكترونية) واستلام شهادة المصادقة.',
            legalRef: 'المادة 4 — القانون 112.12',
          },
          {
            id: 'docs_preparation',
            order: 2,
            title: 'إعداد ومراجعة الوثائق القانونية الـ 4',
            description:
              missingPlaceholderWarnings.length === 0
                ? `تم التحقق من جاهزية بيانات المؤسسين الـ ${founders.length} ورأس المال (${totalCapital} د.م) والتزام المقر.`
                : `يرجى إكمال الحقول المتبقية أعلاه قبل الطباعة (${missingPlaceholderWarnings.length} ملاحظات قانونية).`,
            legalRef: 'المواد 1، 7، 26، 47',
          },
          {
            id: 'signatures_legalization',
            order: 3,
            title: 'طباعة الوثائق والمصادقة على التوقيعات',
            description: `طباعة الوثائق الأربع (نسخة أصلية أو حسب عدد النسخ المطلوب من المصلحة) ومصادقة توقيعات المؤسسين الـ ${founders.length} وصاحب المقر بالمقاطعة أو الجماعة.`,
            legalRef: 'إجراء إداري إلزامي',
          },
          {
            id: 'bank_deposit',
            order: 4,
            title: 'فتح الحساب البنكي المجمد وإيداع رأس المال',
            description: `إيداع رأس المال المحرر (${totalPaidCapital} درهم من أصل ${totalCapital} درهم) في حساب مجمد باسم التعاونية في طور التأسيس داخل أجل 5 أيام والحصول على شهادة التجميد.`,
            legalRef: 'المادة 8 — أجل 5 أيام',
          },
          {
            id: 'local_authority',
            order: 5,
            title: 'إيداع ملف التأسيس لدى السلطة المحلية',
            description: 'تقديم الملف الكامل لدى الباشوية أو القيادة المختصة مقابل وصل إيداع رسمي.',
            legalRef: 'المادة 7 — القانون 112.12',
          },
          {
            id: 'court_registry',
            order: 6,
            title: 'التقييد بالسجل المحلي للتعاونيات بالمحكمة الابتدائية',
            description: 'تسجيل التعاونية لدى كتابة الضبط بالمحكمة الابتدائية لاكتساب الشخصية المعنوية واستلام رقم السجل، مع إشعار ODCO.',
            legalRef: 'المادة 9 — القانون 112.12',
          },
          {
            id: 'tax_bank_activation',
            order: 7,
            title: 'التعريف الضريبي (IF / ICE) ورفع التجميد البنكي',
            description: 'التسجيل في الضريبة المهنية والحصول على التعريف الموحد للمقاولة (ICE) ثم تقديم الشهادات للبنك لتشغيل الحساب.',
            legalRef: 'بدء النشاط الفعلي',
          },
        ];
        const doneCount = creationSteps.filter(s => Boolean(creationStepsStatus[s.id])).length;
        const progressPct = Math.round((doneCount / creationSteps.length) * 100);

        return (
          <Card className="p-5 border-emerald-200 bg-gradient-to-br from-emerald-50/50 to-white">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-bold text-emerald-900 text-base flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  خطوات إنشاء وتأسيس التعاونية (متابعة الإنجاز)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  اضغط على حالة كل خطوة للتبديل بين <strong className="text-emerald-700">تم</strong> و<strong className="text-amber-700">غير تم</strong> (يُحفظ تلقائياً في قاعدة البيانات).
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <Badge color={doneCount === creationSteps.length ? 'green' : doneCount > 0 ? 'blue' : 'amber'}>
                  تم إنجاز {doneCount} من {creationSteps.length} ({progressPct}%)
                </Badge>
                <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
                  غير تم: {creationSteps.length - doneCount}
                </span>
              </div>
            </div>

            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden mb-5">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* 60-Day Name Approval Deadline Countdown */}
            <div className={`mb-5 rounded-2xl border p-4 ${
              !nameCertCountdown
                ? 'bg-slate-50 border-slate-200'
                : creationStepsStatus.court_registry
                  ? 'bg-emerald-50 border-emerald-300'
                  : nameCertCountdown.isExpired
                    ? 'bg-red-50 border-red-300'
                    : nameCertCountdown.isUrgent
                      ? 'bg-amber-50 border-amber-300'
                      : 'bg-blue-50/70 border-blue-200'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    creationStepsStatus.court_registry
                      ? 'bg-emerald-100 text-emerald-700'
                      : nameCertCountdown?.isExpired
                        ? 'bg-red-100 text-red-700'
                        : nameCertCountdown?.isUrgent
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-blue-100 text-blue-700'
                  }`}>
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">
                      العدّاد التنازلي لمهلة {NAME_CERT_VALIDITY_DAYS} يوماً لخطاب التسمية (ODCO)
                    </h4>
                    {nameCertCountdown ? (
                      <p className="text-xs text-slate-600 flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          تاريخ الحصول: <strong>{formatDate(nameCertCountdown.issueDate)}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          آخر أجل لإيداع السجل المحلي: <strong className={nameCertCountdown.isExpired ? 'text-red-700' : 'text-slate-900'}>{formatDate(nameCertCountdown.deadlineDate)}</strong>
                        </span>
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 mt-0.5">
                        أدخل تاريخ استلام خطاب التسمية لحساب المهلة المتبقية.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <label className="font-semibold text-slate-600">تاريخ التسمية:</label>
                  <input
                    type="date"
                    value={nameCertIssueDate}
                    onChange={e => setNameCertIssueDate(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white text-xs font-bold text-slate-800"
                  />
                </div>
              </div>

              {mounted && nameCertCountdown && (
                creationStepsStatus.court_registry ? (
                  <div className="bg-white/90 border border-emerald-200 rounded-xl px-4 py-3 text-xs sm:text-sm font-bold text-emerald-800 flex items-center justify-between flex-wrap gap-2">
                    <span>✓ تم التقييد بالسجل المحلي للتعاونيات بنجاح (بعد انقضاء {nameCertCountdown.elapsedDays} يوماً من أصل {nameCertCountdown.totalDays} يوماً).</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                      <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs">
                        <p className="text-[11px] text-slate-500 font-medium">المنقضية</p>
                        <p className="text-lg font-black text-slate-800">
                          {nameCertCountdown.elapsedDays} <span className="text-xs font-bold text-slate-500">/ {nameCertCountdown.totalDays} يوم</span>
                        </p>
                      </div>
                      <div className={`rounded-xl border p-2.5 shadow-xs ${
                        nameCertCountdown.isExpired
                          ? 'bg-red-100 border-red-300 text-red-900'
                          : nameCertCountdown.isUrgent
                            ? 'bg-amber-100 border-amber-300 text-amber-900'
                            : 'bg-white border-blue-200 text-blue-800'
                      }`}>
                        <p className="text-[11px] font-medium opacity-80">
                          {nameCertCountdown.isExpired ? 'أيام التجاوز' : 'الأيام المتبقية'}
                        </p>
                        <p className="text-lg font-black">
                          {nameCertCountdown.isExpired ? nameCertCountdown.overdueDays : nameCertCountdown.remainingDays}{' '}
                          <span className="text-xs font-bold">يوم</span>
                        </p>
                      </div>
                      <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs">
                        <p className="text-[11px] text-slate-500 font-medium">الساعات</p>
                        <p className="text-lg font-black font-mono text-slate-800">
                          {String(nameCertCountdown.remainingHours).padStart(2, '0')}
                        </p>
                      </div>
                      <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs">
                        <p className="text-[11px] text-slate-500 font-medium">الدقائق</p>
                        <p className="text-lg font-black font-mono text-slate-800">
                          {String(nameCertCountdown.remainingMinutes).padStart(2, '0')}
                        </p>
                      </div>
                      <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-xs col-span-2 sm:col-span-1">
                        <p className="text-[11px] text-slate-500 font-medium">الثواني</p>
                        <p className="text-lg font-black font-mono text-blue-600">
                          {String(nameCertCountdown.remainingSeconds).padStart(2, '0')}
                        </p>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                        <span>المنقضي من المهلة: {nameCertCountdown.elapsedDays} يوم ({nameCertCountdown.progressPercent}%)</span>
                        <span>
                          {nameCertCountdown.isExpired
                            ? 'انتهت المهلة القانونية (60 يوماً) — يجب تجديد التسمية لدى ODCO'
                            : `متبقي ${nameCertCountdown.remainingDays} يوماً لإتمام الإيداع بالمحكمة`}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-white border border-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            nameCertCountdown.isExpired
                              ? 'bg-red-600'
                              : nameCertCountdown.isUrgent
                                ? 'bg-amber-500'
                                : 'bg-blue-600'
                          }`}
                          style={{ width: `${nameCertCountdown.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
              {creationSteps.map(step => {
                const isDone = Boolean(creationStepsStatus[step.id]);
                return (
                  <div
                    key={step.id}
                    className={`p-3.5 rounded-xl border transition shadow-sm flex flex-col justify-between gap-3 ${
                      isDone
                        ? 'bg-emerald-50/70 border-emerald-300'
                        : 'bg-white border-slate-200 hover:border-amber-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                              isDone
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {isDone ? '✓' : step.order}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {step.legalRef}
                          </span>
                        </div>
                        <Badge color={isDone ? 'green' : 'amber'}>
                          {isDone ? 'تم' : 'غير تم'}
                        </Badge>
                      </div>
                      <p className={`font-bold text-sm mb-1 ${isDone ? 'text-emerald-950 line-through decoration-emerald-500/60' : 'text-slate-800'}`}>
                        {step.title}
                      </p>
                      <p className="text-slate-600 leading-relaxed">{step.description}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCreationStep(step.id)}
                      className={`w-full py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition ${
                        isDone
                          ? 'bg-white text-amber-700 border border-amber-300 hover:bg-amber-50'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                      }`}
                    >
                      {isDone ? (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          <span>تغيير إلى: غير تم</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>تحديد كـ: تم ✓</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })()}

      {/* Preview Modal */}
      {previewDoc && (
        <Modal
          isOpen={!!previewDoc}
          onClose={() => setPreviewDoc(null)}
          title={`معاينة وثيقة: ${previewDoc.title}`}
          size="xl"
        >
          <div className="p-2 space-y-4">
            <div className="flex justify-end gap-2 pb-3 border-b border-slate-200">
              <button
                onClick={() =>
                  downloadAsWord(
                    `${previewDoc.id}-${coopName.replace(/\s+/g, '-')}`,
                    previewDoc.title,
                    previewDoc.html
                  )
                }
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700"
              >
                <Download className="w-3.5 h-3.5" />
                تحميل Word (.doc)
              </button>
              <button
                onClick={() => printDocument(previewDoc.title, previewDoc.html)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-bold hover:bg-slate-900"
              >
                <Printer className="w-3.5 h-3.5" />
                طباعة / PDF
              </button>
            </div>
            <div
              className="p-4 bg-white border rounded-xl overflow-y-auto max-h-[70vh] shadow-inner text-sm"
              dangerouslySetInnerHTML={{ __html: sanitizeCooperativeHtml(previewDoc.html) }}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
