'use client';

import { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from 'react';
import { Card, Badge, Modal } from '@/components/ui';
import { db } from '@/lib/db';
import { formatDate } from '@/lib/utils';
import { computeNameCertCountdown, NAME_CERT_VALIDITY_DAYS } from '@/lib/cooperative-deadlines';
import {
  escapeHtml,
  extractPlainTextFromHtml,
  sanitizeCooperativeHtml,
  sanitizeFilename,
} from '@/lib/html-sanitize';
import type {
  CooperativeProfile,
  CooperativeMember,
  CoopFoundingDocsConfig,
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
  const cleanCoopName = coopName.replace(/^تعاونية\s*:?\s*/, '').trim() || 'مراعي الوادي';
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
  const shareValue = initialCfg.shareValue ?? profile.shareUnitValue ?? 100;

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
    if (totalCapital < 1000) {
      issues.push('الحد الأدنى القانوني لرأس المال عند التأسيس هو 1000 درهم');
    }
    return issues;
  }, [ownerName, ownerCin, ownerAddress, founders, totalCapital]);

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
      coopName,
      nameCertRef,
      nameCertIssueDate,
      sessionSecretary,
      managerName,
      managerCin,
      managerMandate,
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
      coopName,
      nameCertRef,
      nameCertIssueDate,
      sessionSecretary,
      managerName,
      managerCin,
      managerMandate,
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

  const persistFoundingDocs = useCallback(async (configToSave: CoopFoundingDocsConfig) => {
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

  // حفظ تلقائي فقط عند تغيّر القيم فعلياً مقارنة بآخر نسخة محفوظة، وبعد توقف الكتابة بـ 1000ms
  useEffect(() => {
    if (lastSavedJsonRef.current === null) {
      lastSavedJsonRef.current = serializedConfig;
      return;
    }
    if (serializedConfig === lastSavedJsonRef.current) return;

    const timer = setTimeout(() => {
      void persistFoundingDocs(currentConfig);
    }, 1000);
    return () => clearTimeout(timer);
  }, [serializedConfig, currentConfig, persistFoundingDocs]);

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

  // --- Document HTML Generators ---

  // Document 1: محضر الجمع العام التأسيسي (متوافق مع المواد 1 و7 و8 و9 و26 و27 و47 من القانون 112.12)
  function generateDoc1HTML(): string {
    const secondFounderName =
      founders[1] && !founders[1].fullName.includes('[') && founders[1].fullName.trim()
        ? founders[1].fullName.trim()
        : '';
    const effectiveSecretary = escapeHtml(
      sessionSecretary.trim() || secondFounderName || '........................'
    );
    const safeCertRef = escapeHtml(nameCertRef.trim());
    const certSubtitle = safeCertRef
      ? `<p style="font-size: 12px; color: #334155; margin: 4px 0 0 0;">رقم شهادة المصادقة على التسمية (ODCO): <strong>${safeCertRef}</strong></p>`
      : '';
    const eCleanCoopName = escapeHtml(cleanCoopName);
    const eFullCoopTitle = escapeHtml(fullCoopTitle);
    const eAssemblyDay = escapeHtml(assemblyDay);
    const eAssemblyDate = escapeHtml(assemblyDate);
    const eAssemblyStart = escapeHtml(assemblyTimeStart);
    const eAssemblyEnd = escapeHtml(assemblyTimeEnd);
    const eHqAddress = escapeHtml(headquartersAddress);
    const eTerritorialScope = escapeHtml(territorialScope);
    const eManagerName = escapeHtml(managerName);
    const eManagerCin = escapeHtml(managerCin);
    const eManagerMandate = escapeHtml(managerMandate);
    const eCityPlace = escapeHtml(cityPlace);

    const foundersTableRows = founders
      .map(
        (f, idx) => `
      <tr>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${idx + 1}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-weight: bold;">${escapeHtml(f.fullName)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.cin)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.role)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.shares)}</td>
        <td style="border: 1px solid #475569; padding: 6px; width: 130px;"></td>
      </tr>
    `
      )
      .join('');

    return `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 1.65; color: #0f172a; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 18px;">
          <p style="font-size: 13px; color: #475569; margin: 0;">المملكة المغربية — ملف تأسيس تعاونية وفق القانون رقم 112.12 (الظهير الشريف رقم 1.14.189)</p>
          <h1 style="font-size: 22px; font-weight: 800; color: #1e3a8a; margin: 8px 0 4px 0;">محضر الجمع العام التأسيسي</h1>
          <p style="font-size: 16px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${eCleanCoopName}</p>
          ${certSubtitle}
        </div>

        <p style="text-align: justify; font-size: 13.5px; margin-bottom: 10px;">
          في يوم <strong>${eAssemblyDay} ${eAssemblyDate}</strong> على الساعة <strong>${eAssemblyStart}</strong>، انعقد بمقر <strong>${eHqAddress}</strong>، الجمع العام التأسيسي لـ <strong>${eFullCoopTitle}</strong> (في طور التأسيس)، وذلك طبقاً لمقتضيات القانون رقم 112.12 المتعلق بالتعاونيات ونصوصه التطبيقية.
        </p>
        <p style="text-align: justify; font-size: 13.5px; margin-bottom: 14px;">
          حضر هذا الاجتماع كافة الأعضاء المؤسسين البالغ عددهم <strong>${founders.length}</strong> أعضاء والمبينة أسماؤهم وتوقيعاتهم في الجدول المرفق أسفله. وبعد التحقق من استيفاء النصاب القانوني، تَرَأَس الجلسة السيد <strong>${eManagerName}</strong> (CIN: <strong>${eManagerCin}</strong>) وتولى كتابة محضرها السيد(ة) <strong>${effectiveSecretary}</strong>.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-right: 4px solid #1e3a8a; padding-right: 8px; margin: 16px 0 8px 0;">جدول الأعمال:</h3>
        <ol style="font-size: 13.5px; margin: 0 22px 14px 0; padding: 0; line-height: 1.75;">
          <li>قراءة ومناقشة مشروع النظام الأساسي للتعاونية (8 أبواب، 35 مادة) والمصادقة عليه وتحديد الصنف والغرض والمقر والدائرة الترابية والمدة.</li>
          <li>المصادقة على الاكتتاب الكامل في رأس المال ولائحة الأعضاء المؤسسين المكتتبين والمبلغ المحرر، والتصريح بشأن الحصص العينية.</li>
          <li>تعيين مسير التعاونية وتحديد مدة انتدابه وصلاحياته الإدارية والمالية والبنكية طبقاً للمادة 47 من القانون رقم 112.12.</li>
          <li>تفويض المسير لإيداع الأموال في الحساب البنكي المجمد داخل أجل 5 أيام (المادة 8) وإتمام إجراءات الإيداع والتسجيل بالسجل المحلي للتعاونيات (المادة 9).</li>
        </ol>

        <h3 style="font-size: 15px; color: #1e3a8a; border-right: 4px solid #1e3a8a; padding-right: 8px; margin: 16px 0 8px 0;">وقائع الجمع العام والقرارات المتخذة:</h3>
        <p style="text-align: justify; font-size: 13.5px; margin-bottom: 8px;">
          بعد افتتاح الجلسة ومناقشة كافة النقط المدرجة بجدول الأعمال، اتخذ الجمع العام التأسيسي بالإجماع القرارات التالية:
        </p>
        <ul style="font-size: 13.5px; margin: 0 22px 14px 0; padding: 0; line-height: 1.8;">
          <li><strong>القرار الأول (المصادقة على التأسيس والنظام الأساسي):</strong> تمت تلاوة مشروع النظام الأساسي لـ <strong>${eFullCoopTitle}</strong> المتكون من <strong>8 أبواب و35 مادة</strong> بنداً بنداً والمصادقة عليه بالإجماع دون تحفظ وفق مقتضيات القانون رقم 112.12${safeCertRef ? `، وبناءً على شهادة التسمية الصادرة عن مكتب تنمية التعاون رقم (<strong>${safeCertRef}</strong>)` : ''}، كتعاونية فلاحية تجمع بين تسويق المنتوجات وتقديم الخدمات وفق المادة 1 (غرضها الرئيسي تربية الدواجن، والأنشطة التكميلية تربية المواشي والأعلاف البديلة والتسويق)، ومدتها <strong>99 سنة</strong>، ومقرها الاجتماعي بـ <strong>${eHqAddress}</strong>، ودائرتها الترابية في: <strong>${eTerritorialScope}</strong>.</li>
          <li><strong>القرار الثاني (رأس المال، الاكتتاب الكامل، والحصص العينية):</strong> المصادقة على لائحة الأعضاء المؤسسين البالغ عددهم <strong>${founders.length}</strong> والمكتتبين في <strong>كامل</strong> رأس المال المبدئي القابل للتغيير والمحدد في مبلغ <strong>${escapeHtml(totalCapital)} درهم</strong>، والمقسم إلى <strong>${escapeHtml(totalShares)} حصة</strong> اجتماعية اسمية بقيمة <strong>${escapeHtml(shareValue)} درهم</strong> لكل حصة. مع تسجيل تحرير مبلغ <strong>${escapeHtml(totalPaidCapital)} درهم</strong> عند التأسيس (بما لا يقل عن الربع 25% لكل عضو طبقاً للمادة 26) والتزام الأعضاء بتحرير الباقي داخل أجل أقصاه 3 سنوات، والتصريح بعدم تقديم أي <strong>حصص عينية</strong> عند التأسيس طبقاً للمادة 27 من القانون رقم 112.12.</li>
          <li><strong>القرار الثالث (تعيين المسير وصلاحياته البنكية والإدارية):</strong> تعيين السيد <strong>${eManagerName}</strong>، الحامل للبطاقة الوطنية للتعريف رقم <strong>${eManagerCin}</strong>، مسيراً وحيداً للتعاونية لمدة <strong>${eManagerMandate}</strong> قابلة للتجديد طبقاً للمادة 47 من القانون رقم 112.12، مع تخويله كافة الصلاحيات القانونية والإدارية لإدارة شؤون التعاونية وتمثيلها أمام المحاكم والإدارات والأغيار، و<strong>فتح وتشغيل وإغلاق الحسابات البنكية والبريدية وتوقيع الشيكات والتحويلات المالية والأوراق التجارية بمفرده باسم التعاونية</strong>. وقد صرح المعني بالأمر بقبول هذه المهمة وبخلوه من أي مانع قانوني.</li>
          <li><strong>القرار الرابع (التجميد البنكي وإجراءات التسجيل والإيداع القانوني):</strong> تفويض مسير التعاونية السيد <strong>${eManagerName}</strong> للقيام بجميع الإجراءات القانونية والإدارية، لا سيما: إيداع المبلغ المحرر (<strong>${escapeHtml(totalPaidCapital)} درهم</strong>) في <strong>حساب بنكي مجمد</strong> باسم التعاونية في طور التأسيس داخل أجل لا يتعدى <strong>خمسة (5) أيام</strong> من تاريخ تلقي الأموال طبقاً للمادة 8 من القانون 112.12 واستلام شهادة التجميد؛ وإيداع ملف التأسيس لدى السلطة المحلية المختصة؛ وتقييد التعاونية في <strong>السجل المحلي للتعاونيات</strong> بكتابة الضبط بالمحكمة الابتدائية المختصة طبقاً للمادة 9 من القانون 112.12، وإشعار مكتب تنمية التعاون والمصالح المختصة.</li>
        </ul>

        <p style="font-size: 13.5px; margin-top: 10px;">وإذ لم تبق أي نقطة أخرى في جدول الأعمال، رُفِعَت الجلسة على الساعة <strong>${eAssemblyEnd}</strong> من نفس اليوم، وحُرّر هذا المحضر ليدلى به عند الاقتضاء.</p>

        <h3 style="font-size: 15px; color: #1e3a8a; margin: 18px 0 8px 0;">توقيعات الأعضاء المؤسسين الحاضرين:</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 18px;">
          <thead>
            <tr style="background-color: #1e3a8a; color: white;">
              <th style="border: 1px solid #475569; padding: 6px; width: 35px;">ر.ت</th>
              <th style="border: 1px solid #475569; padding: 6px;">الاسم الكامل</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 105px;">رقم البطاقة (CIN)</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 95px;">الصفة</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 55px;">الحصص</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 130px;">التوقيع</th>
            </tr>
          </thead>
          <tbody>
            ${foundersTableRows}
          </tbody>
        </table>

        <p style="font-size: 13.5px; font-weight: bold; margin: 14px 0 10px 0;">حرر بـ ${eCityPlace} في ${eAssemblyDate}</p>
        <div style="margin-top: 10px; display: flex; justify-content: space-between; gap: 20px; font-size: 13.5px; font-weight: bold;">
          <div style="text-align: center; min-width: 220px;">
            <p style="margin: 0 0 32px 0;">إمضاء رئيس الجلسة ومسير التعاونية (مصادق عليه)</p>
            <p style="margin: 0; font-weight: normal;">السيد: ${eManagerName}</p>
          </div>
          <div style="text-align: center; min-width: 220px;">
            <p style="margin: 0 0 32px 0;">إمضاء كاتب الجلسة</p>
            <p style="margin: 0; font-weight: normal;">السيد(ة): ${effectiveSecretary}</p>
          </div>
        </div>
      </div>
    `;
  }

  // Document 2: النظام الأساسي للتعاونية (نموذج شامل من 35 مادة في 8 أبواب متوافق مع القانون 112.12 ونموذج ODCO)
  function generateDoc2HTML(): string {
    const safeCertRef = escapeHtml(nameCertRef.trim());
    const certSnippet = safeCertRef
      ? `، والمصادق على تسميتها بموجب شهادة التسمية الصادرة عن مكتب تنمية التعاون تحت رقم (<strong>${safeCertRef}</strong>)`
      : '';
    const certSubtitle = safeCertRef
      ? `<p style="font-size: 12px; color: #334155; margin: 4px 0 0 0;">رقم شهادة المصادقة على التسمية (ODCO): <strong>${safeCertRef}</strong></p>`
      : '';
    const eCleanCoopName = escapeHtml(cleanCoopName);
    const eFullCoopTitle = escapeHtml(fullCoopTitle);
    const eHqAddress = escapeHtml(headquartersAddress);
    const eTerritorialScope = escapeHtml(territorialScope);
    const eManagerMandate = escapeHtml(managerMandate);
    const eManagerName = escapeHtml(managerName);
    const eManagerCin = escapeHtml(managerCin);
    const eCityPlace = escapeHtml(cityPlace);
    const eAssemblyDate = escapeHtml(assemblyDate);

    const foundersSignatures = founders
      .map(
        (f, idx) => `
      <tr>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${idx + 1}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-weight: bold;">${escapeHtml(f.fullName)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.cin)}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-size: 12px;">${escapeHtml(f.address)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.shares)}</td>
        <td style="border: 1px solid #475569; padding: 6px; width: 120px;"></td>
      </tr>
    `
      )
      .join('');

    return `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 1.65; color: #0f172a; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 14px; margin-bottom: 18px;">
          <p style="font-size: 13px; color: #475569; margin: 0;">المملكة المغربية — وفق مقتضيات القانون رقم 112.12 المتعلق بالتعاونيات (الظهير الشريف رقم 1.14.189)</p>
          <h1 style="font-size: 22px; font-weight: 800; color: #1e3a8a; margin: 8px 0 4px 0;">النظام الأساسي للتعاونية</h1>
          <p style="font-size: 16px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${eCleanCoopName}</p>
          ${certSubtitle}
        </div>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الأول: التأسيس، التسمية، الصنف، المقر، الدائرة الترابية، المدة، والغرض</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 1 (التأسيس والتسمية):</strong> تؤسس بين الأعضاء المؤسسين الموقعة أسماؤهم والمبينة هوياتهم الكاملة وأرقام بطائقهم الوطنية وعناوينهم الشخصية في الجدول المرفق بآخر هذا النظام الأساسي، وبين كل من سينخرط فيها لاحقاً، تعاونية خاضعة لمقتضيات القانون رقم 112.12 المتعلق بالتعاونيات، تحمل تسمية: <strong>${eFullCoopTitle}</strong>${certSnippet}.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 2 (الصنف القانوني والمبادئ التعاونية):</strong> تكتسي التعاونية الصبغة الفلاحية وتندرج ضمن التعاونيات التي تجمع بين تثمين وتسويق منتجات أعضائها وتزويدهم بعوامل الإنتاج والخدمات الفلاحية طبقاً للمادة 1 من القانون رقم 112.12. وتزاول نشاطها وفق المبادئ التعاونية العالمية، لا سيما: العضوية الاختيارية والمفتوحة، التسيير الديمقراطي (صوت واحد لكل عضو)، المساهمة الاقتصادية للأعضاء، الاستقلال الذاتي، التربية والتكوين، التعاون بين التعاونيات، والالتزام نحو التنمية المحلية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 3 (المقر الاجتماعي والدائرة الترابية):</strong> يحدد المقر الاجتماعي للتعاونية بـ: <strong>${eHqAddress}</strong>، وتمتد دائرتها الترابية إلى: <strong>${eTerritorialScope}</strong>. ويمكن نقل المقر داخل الدائرة الترابية بقرار معلل من المسير بعد إشعار الأعضاء، أما نقله إلى خارج الدائرة الترابية فلا يتم إلا بقرار من الجمع العام غير العادي وتعديل هذا النظام الأساسي.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 4 (المدة):</strong> حددت مدة التعاونية في <strong>99 سنة</strong> تبتدئ من تاريخ تقييدها في السجل المحلي للتعاونيات لدى كتابة الضبط بالمحكمة الابتدائية المختصة، ما لم يتم حلها قبل الأوان أو تمديدها وفق المقتضيات القانونية والنظامية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 5 (الغرض والأنشطة):</strong> تهدف التعاونية إلى تحسين الوضعية الاقتصادية والاجتماعية لأعضائها وتطوير قدراتهم الإنتاجية والتسويقية عبر مزاولة الأنشطة الفلاحية التالية:
        </p>
        <ul style="font-size: 13px; margin: 4px 22px 10px 0; padding: 0; line-height: 1.7;">
          <li><strong>الغرض الرئيسي:</strong> تربية الدواجن بمختلف أصنافها وإنتاج وتسويق منتجاتها (البيض، اللحوم البيضاء، والكتاكيت) وفق المعايير الصحية والبيطرية المعتمدة.</li>
          <li><strong>الأنشطة الموازية والتكميلية:</strong> تربية المواشي وتسمينها، إنتاج الأعلاف الطبيعية والبديلة وتثمينها وتصنيعها، واقتناء أو كراء المعدات والتجهيزات الفلاحية لفائدة الأعضاء.</li>
          <li>تسويق المنتوجات الفلاحية الخام أو المحولة للأعضاء، وتنظيم دورات للتكوين والتأطير التقني لفائدتهم، وإبرام شراكات التمويل والدعم مع المؤسسات العمومية والخاصة.</li>
          <li>القيام بجميع العمليات التجارية والصناعية والمالية والعقارية المرتبطة بصورة مباشرة أو غير مباشرة بتحقيق غرضها الاجتماعي، مع إمكانية التعامل مع الأغيار في حدود المسموح به قانوناً وبما يخدم مصلحة الأعضاء.</li>
        </ul>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الثاني: رأس المال القابل للتغيير والحصص الاجتماعية</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 6 (رأس المال المبدئي وقابليته للتغيير):</strong> يحدد رأس المال المكتتب به عند التأسيس في مبلغ <strong>${escapeHtml(totalCapital)} درهم</strong>، مقسم إلى <strong>${escapeHtml(totalShares)} حصة</strong> اجتماعية اسمية، قيمة كل حصة <strong>${escapeHtml(shareValue)} درهم</strong>. ويُعد رأس مال التعاونية <strong>قابلاً للتغيير</strong>؛ إذ تجوز الزيادة فيه بانضمام أعضاء جدد أو باكتتاب حصص إضافية، كما يجوز تخفيضه نتيجة استرجاع الحصص بسبب الانسحاب أو الفصل أو الوفاة، شريطة ألا يقل بأي حال عن الحد الأدنى القانوني المحدد في <strong>1000 درهم</strong>، وألا ينزل عن ثلاثة أرباع (3/4) أعلى مبلغ بلغه رأس المال منذ التأسيس إلا بقرار استثنائي من الجمع العام غير العادي طبقاً للمادة 26 من القانون رقم 112.12.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 7 (الاكتتاب وتحرير الحصص):</strong> يلتزم كل عضو بالاكتتاب في <strong>حصة اجتماعية واحدة (${escapeHtml(shareValue)} درهم) على الأقل</strong> عند التأسيس أو الانخراط. وتُحرر الحصص النقدية بنسبة <strong>ربع قيمتها (25%) على الأقل</strong> عند الاكتتاب، على أن يتم تحرير الباقي بدفعة واحدة أو على دفعات داخل أجل أقصاه <strong>ثلاث (3) سنوات</strong> من تاريخ التقييد بالسجل المحلي أو تاريخ القبول، بناءً على طلب المسير.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 8 (الحصص العينية ومكافأة رأس المال):</strong> يصرح الأعضاء المؤسسون أنه <strong>لم تُقدَّم أي حصص عينية</strong> عند التأسيس؛ وفي حال تقديم حصص عينية لاحقاً (عقارات أو تجهيزات أو منقولات)، يتم وصفها وتقييمها وجوباً وفق مسطرة التقييم المنصوص عليها في القانون رقم 112.12 ومصادقة الجمع العام غير العادي. ولا تمنح أي فائدة قارة على الحصص الاجتماعية ما لم يقرر الجمع العام العادي تخصيص مكافأة محدودة للحصص المحررة بالكامل ضمن السقف القانوني المسموح به.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 9 (طبيعة الحصص وشروط تفويتها):</strong> تكون الحصص الاجتماعية اسمية وغير قابلة للتجزئة ولا للتداول في السوق، وتُقيد ببياناتها في سجل الأعضاء بمقر التعاونية. ولا يجوز تفويتها أو التنازل عنها لأي عضو آخر أو للغير المستوفي لشروط الانخراط إلا بعد موافقة المسير ومصادقة الجمع العام، وبالقيمة الاسمية للحصة دون أي مضاربة.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 10 (نطاق مسؤولية الأعضاء):</strong> تتحدد مسؤولية كل عضو عن ديون التعاونية والتزاماتها في حدود <strong>قيمة الحصص الاجتماعية التي اكتتب بها</strong>، وذلك طبقاً لأحكام المادة 31 من القانون رقم 112.12، ولا يُسأل العضو في ذمته المالية الخاصة خارج حدود اكتتابه.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الثالث: العضوية — القبول، الحقوق، الالتزامات، والجزاءات، والانسحاب</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 11 (شروط الانخراط والقبول):</strong> يقبل عضواً في التعاونية كل شخص ذاتي راشد متمتع بالأهلية المدنية، أو شخص اعتباري تتوفر فيه الشروط القانونية، يمارس نشاطاً يدخل في غرض التعاونية أو له مصلحة مباشرة في الاستفادة من خدماتها داخل الدائرة الترابية، ولا ينتمي لتعاونية منافسة في نفس الغرض. يُودَع طلب الانخراط كتابةً لدى المسير الذي يبت فيه مؤقتاً ويعرضه على أقرب جمع عام عادي للمصادقة النهائية بالأغلبية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 12 (حقوق الأعضاء):</strong> يتمتع كل عضو مقيد بسجل التعاونية بالحقوق التالية: (1) الاستفادة على قدم المساواة من خدمات التعاونية وتجهيزاتها وتسويق منتجاته عبرها؛ (2) حضور الجموع العامة والمشاركة في المداولات والتصويت والترشح لمهام التسيير والرقابة بصوت واحد؛ (3) الاطلاع بمقر التعاونية، خلال الخمسة عشر (15) يوماً السابقة لانعقاد الجمع العام العادي، على سجل الأعضاء والقوائم التركيبية السنوية وتقارير المسير ولجنة الرقابة ومشاريع القرارات؛ (4) استلام نصيبه من الراجع التعاوني عند تحقيقه.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 13 (التزامات الأعضاء وتعهداتهم):</strong> يلتزم كل عضو تجاه التعاونية بما يلي: (1) احترام النظام الأساسي والنظام الداخلي وقرارات الجمع العام؛ (2) الوفاء بالتعهدات المكتتبة عند الانخراط، لا سيما تسليم حصة الإنتاج المتفق عليها أو التزود عبر التعاونية والتقيد بالضوابط التقنية والصحية والبيطرية لتربية الدواجن؛ (3) تحرير باقي قيمة الحصص داخل الآجال القانونية؛ (4) المحافظة على ممتلكات التعاونية وتجهيزاتها والامتناع عن أي منافسة غير مشروعة أو إفشاء للأسرار المهنية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 14 (الجزاءات المترتبة عن الإخلال بالالتزامات):</strong> في حالة إخلال العضو بالتزاماته أو تعهداته، تطبق في حقه الجزاءات التدرجية التالية: (1) <strong>الإنذار الكتابي</strong> يوجهه المسير مع تحديد أجل لتصحيح الوضعية؛ (2) <strong>تعليق الاستفادة مؤقتاً أو تطبيق الغرامة التعاقدية</strong> المنصوص عليها في النظام الداخلي في حال الإخلال بتعهدات التوريد أو التأخر غير المبرر؛ (3) <strong>الإقالة والفصل النهائي</strong> بقرار معلل من الجمع العام في حالة التكرار أو المخالفة الجسيمة، بعد استدعاء المعني وتمكينه من تقديم دفاعه.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 15 (الانسحاب الاختياري):</strong> يحق لكل عضو الانسحاب من التعاونية بتوجيه إشعار كتابي للمسير بواسطة رسالة مضمونة مع الإشعار بالتوصل أو مقابل وصل إيداع، وذلك قبل اختتام السنة المالية بشهرين على الأقل، مع التزامه بإتمام تعهداته الجارية تجاه التعاونية إلى نهاية السنة المالية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 16 (الفصل، فقدان الأهلية، والوفاة):</strong> يفصل العضو بقرار معلل من الجمع العام متى فقد أحد شروط الانخراط، أو توقف دون مبرر مقبول عن التعامل مع التعاونية لمدة سنتين متتاليتين، أو ارتكب فعلاً يضر بسمعتها وأموالها. وفي حالة الوفاة أو فقدان الأهلية، تنتقل الحقوق المالية للحصص إلى الورثة أو الممثل القانوني، ويجوز لأحد الورثة المستوفي لشروط العضوية طلب الحلول محل مورثه بعد موافقة المسير ومصادقة الجمع العام.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 17 (مسطرة استرجاع الحصص عند انتهاء العضوية):</strong> يسترد العضو المنسحب أو المفصول أو ورثة المتوفى قيمة حصصه المحررة فعلياً، مخصوماً منها عند الاقتضاء نصيبه النسبي من الخسائر المسجلة في ختام السنة المالية التي تم فيها الخروج، وذلك داخل أجل أقصاه <strong>سنة واحدة</strong> من تاريخ مصادقة الجمع العام على حسابات تلك السنة، وبشرط عدم المساس بالحد الأدنى القانوني لرأس المال. وتسقط بالتقادم المبالغ غير المطالب بها بعد مضي خمس (5) سنوات.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الرابع: الجموع العامة</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 18 (تكوين الجمع العام والتصويت والوكالة):</strong> يتكون الجمع العام من جميع الأعضاء المقيدين بسجل التعاونية إلى غاية تاريخ الاستدعاء، وهو أعلى هيئة تقريرية فيها. ولكل عضو <strong>صوت واحد</strong> مهما كان عدد حصصه. ويجوز للعضو الغائب لعذر مقبول أن يوكل كتابةً عضواً آخر لتمثيله والتصويت نيابةً عنه، شريطة ألا يحمل العضو الوكيل أكثر من <strong>وكالة واحدة</strong> في الاجتماع نفسه.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 19 (الاستدعاء وجدول الأعمال):</strong> توجه الدعوة إلى انعقاد الجمع العام من طرف المسير (أو بطلب كتابي من ثلث الأعضاء عند امتناعه أو شغور منصبه) بواسطة رسالة مضمونة أو إشعار كتابي مقابل توقيع بالاستلام، قبل تاريخ الاجتماع بـ <strong>15 يوماً على الأقل</strong>، متضمنةً التاريخ والساعة والمكان وجدول الأعمال الدقيق.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 20 (الجمع العام العادي واختصاصاته):</strong> ينعقد الجمع العام العادي وجوباً مرة في السنة على الأقل خلال الستة أشهر الموالية لاختتام السنة المالية. ويختص بالنظر والمصادقة على التقريرين الأدبي والمالي والحسابات السنوية، وإبراء ذمة المسير، وتوزيع الفائض الصافي أو تغطية العجز، وتعيين المسير أو عزله وتحديد تعويضاته إن أُقرت، والمصادقة على قبول الأعضاء وفصلهم والنظام الداخلي، وكل القرارات غير الماسة بتعديل النظام الأساسي.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 21 (نصاب وأغلبية الجمع العام العادي):</strong> طبقاً للمادة 43 من القانون رقم 112.12، يصح انعقاد الجمع العام العادي: (1) في <strong>الدعوة الأولى</strong> بحضور أو تمثيل <strong>نصف الأعضاء (1/2)</strong> على الأقل؛ (2) في <strong>الدعوة الثانية</strong> (داخل أجل لا يقل عن 10 أيام عند تعذر النصاب الأول) بحضور أو تمثيل <strong>ربع الأعضاء (1/4)</strong> على الأقل؛ (3) في <strong>الدعوة الثالثة</strong> بحضور <strong>عُشر الأعضاء (1/10)</strong> على الأقل شريطة ألا يقل العدد عن <strong>عضوين اثنين</strong> متى كان عدد الأعضاء يساوي أو يقل عن عشرين (20) عضواً. وتصدر القرارات بأغلبية الأصوات المعبر عنها.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 22 (الجمع العام غير العادي، نصابه، وأغلبيته):</strong> يختص الجمع العام غير العادي طبقاً للمادة 42 من القانون رقم 112.12 حصراً بتعديل النظام الأساسي، أو الانضمام لاتحاد تعاونيات، أو الاندماج أو الانفصال أو التحويل، أو تمديد مدة التعاونية أو حلها المسبق، أو تقييم الحصص العينية. ويصح نصابه في <strong>الدعوة الأولى</strong> بحضور <strong>ثلاثة أرباع (3/4)</strong> الأعضاء على الأقل، وفي <strong>الدعوة الثانية</strong> بـ<strong>النصف (1/2)</strong> على الأقل، وفي <strong>الدعوة الثالثة</strong> بـ<strong>العُشر (1/10)</strong> على ألا يقل عن <strong>عضوين</strong> متى بلغ عدد الأعضاء 20 عضواً فأقل. وتتخذ قراراته وجوباً بأغلبية <strong>ثلثي (2/3)</strong> الأصوات المعبر عنها.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 23 (تسيير الجلسة ومحاضر المداولات):</strong> يرأس الجمع العام مسير التعاونية أو عضو ينتخبه الجمع عند الاقتضاء، ويساعده كاتب للجلسة، مع توقيع ورقة حضور الأعضاء الحاضرين والممثلين. وتدون جميع المداولات والقرارات في سجل خاص لمحاضر الجموع العامة مرقم ومؤشر عليه لدى كتابة الضبط بالمحكمة الابتدائية، يوقعه رئيس الجلسة والكاتب.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الخامس: التسيير والإدارة والرقابة</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 24 (طريقة التسيير وتعيين المسير الأول):</strong> طبقاً لمقتضيات المادة 47 من القانون رقم 112.12، يتولى تسيير التعاونية <strong>مسير واحد</strong> يعينه الجمع العام لمدة <strong>${eManagerMandate}</strong> قابلة للتجديد (على ألا تتجاوز كل مدة انتداب ثلاث سنوات). وبموجب هذا النظام الأساسي ومحضر الجمع العام التأسيسي، عُيّن مسيراً أولاً للتعاونية السيد <strong>${eManagerName}</strong>، الحامل للبطاقة الوطنية للتعريف رقم <strong>${eManagerCin}</strong>، الذي يصرح بقبول المهمة وخلوه من أي مانع قانوني.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 25 (صلاحيات المسير وحدودها):</strong> يتمتع المسير بكامل الصلاحيات القانونية والإدارية لإدارة شؤون التعاونية وتمثيلها، ولا سيما: (1) تمثيل التعاونية أمام المحاكم والإدارات العمومية والجماعات ومكتب تنمية التعاون والأغيار؛ (2) فتح وتشغيل وإغلاق الحسابات البنكية والبريدية وتوقيع الشيكات والتحويلات والأوراق التجارية باسم التعاونية؛ (3) إبرام عقود البيع والشراء والتوريد والشراكة وتوظيف المستخدمين؛ (4) إعداد الميزانية السنوية والقوائم التركيبية والتقريرين الأدبي والمالي ومسك السجلات الإلزامية. <strong>القيود:</strong> لا يجوز للمسير بيع أو رهن عقارات التعاونية أو الاقتراض بما يفوق السقف المحدد من الجمع العام أو منح كفالات إلا بإذن مسبق من الجمع العام.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 26 (واجبات المسير، مسؤوليته، المكافأة، والعزل):</strong> يلتزم المسير ببذل عناية الرجل المتبصر في تسيير التعاونية، ويُمنع عليه استغلال أموالها لأغراضه الشخصية أو إبرام اتفاقيات فيها تضارب مصالح دون موافقة الجمع العام، ويسأل مدنياً وجنائياً عن الأخطاء الجسيمة ومخالفات القانون أو النظام الأساسي. وتكون مهمة المسير مجانية مع حقه في استرجاع مصاريف التنقل والمهام المبررة، ما لم يقرر الجمع العام العادي تخصيص تعويض محدد له. ويمكن عزله في أي وقت بقرار معلل من الجمع العام العادي متى أخل بالتزاماته، كما يحق له الاستقالة بإشعار كتابي مسبق بـ 30 يوماً مع تقديم حساب التسيير.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 27 (لجنة الرقابة ومراقبة الحسابات):</strong> يحق للجمع العام العادي انتخاب لجنة للرقابة مكونة من ثلاثة (3) أعضاء من غير المسيرين للتحقق من الجرد والصندوق والسجلات ومراقبة التسيير وتقديم تقرير سنوي للجمع العام. وعند تجاوز التعاونية للسقف القانوني لرقم المعاملات المحدد تطبيقاً للمادة 72 من القانون رقم 112.12 (أو بقرار اختياري من الجمع العام)، يُعيَّن مراقب للحسابات وفق القوانين الجاري بها العمل.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب السادس: السنة المالية، المحاسبة، توزيع الفائض، والعجز</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 28 (السنة المالية والسجلات الإلزامية):</strong> تبتدئ السنة المالية في <strong>فاتح يناير</strong> وتنتهي في <strong>31 دجنبر</strong> من كل سنة؛ واستثناءً تبتدئ السنة الأولى من تاريخ التقييد بالسجل المحلي للتعاونيات وتنتهي في 31 دجنبر من نفس السنة. وتُمسك وجوباً بمقر التعاونية السجلات القانونية المرقمة والمؤشر عليها طبقاً للقانون 112.12 والمخطط المحاسبي التعاوني، خاصة سجل الأعضاء وسجل محاضر الجموع العامة والدفاتر المحاسبية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 29 (توزيع الفائض السنوي الصافي):</strong> بعد خصم جميع التكاليف والاستهلاكات والمؤونات، يوزع الفائض السنوي الصافي طبقاً للمادة 69 من القانون رقم 112.12 على الترتيب التالي: (1) اقتطاع <strong>10% على الأقل</strong> لتكوين <strong>الاحتياطي القانوني</strong>؛ (2) تخصيص ما يقرره الجمع العام لاحتياطيات اختيارية أو صندوق التكوين والدعم الاجتماعي أو مكافأة محدودة للحصص المحررة إن تم اعتمادها؛ (3) توزيع الباقي على الأعضاء في شكل <strong>راجع تعاوني (رستورن)</strong> وذلك <strong>بنسبة حجم المعاملات والعمليات</strong> التي أنجزها كل عضو مع التعاونية خلال السنة، وليس بنسبة حصصه في رأس المال.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 30 (تغطية العجز السنوي):</strong> في حالة تسجيل عجز مالي عند اختتام السنة المالية، تتم تغطيته بالأولوية من الاحتياطيات الاختيارية، ثم من الاحتياطي القانوني عند الاقتضاء، أو يُرحَّل للسنوات المقبلة بقرار من الجمع العام لتغطيته من الفوائض المستقبلية.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب السابع: المراقبة، الصلح والتحكيم، وتعديل النظام الأساسي</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 31 (المراقبة والصلح والتحكيم):</strong> تخضع التعاونية للمراقبة الإدارية والمالية المنصوص عليها في القانون رقم 112.12، وتلتزم بموافاة مكتب تنمية التعاون والسلطات المختصة بالوثائق الدورية المستوجبة. وفي حالة نشوب أي نزاع بين الأعضاء أو بينهم وبين المسير بشأن شؤون التعاونية، يُعرض النزاع وجوباً على مسطرة <strong>الصلح الودي والتحكيم الداخلي</strong> خلال أجل 30 يوماً قبل اللجوء إلى المحكمة الابتدائية المختصة التي يقع بدائرتها مقر التعاونية.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 32 (النظام الداخلي وتعديل النظام الأساسي):</strong> يضع المسير مشروع نظام داخلي ينظم الجوانب العملية والتقنية اليومية لتربية الدواجن والتسويق، ويعرضه على الجمع العام العادي للمصادقة. ولا يجوز إدخال أي تعديل على هذا النظام الأساسي إلا بقرار من الجمع العام غير العادي، مع إيداع التعديلات والتقييدات المعدلة لدى السجل المحلي للتعاونيات داخل الأجل القانوني.
        </p>

        <h3 style="font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 14px;">الباب الثامن: التحويل، الاندماج، الحل والتصفية</h3>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 33 (التحويل والاندماج والانفصال):</strong> يجوز للتعاونية بقرار من الجمع العام غير العادي أن تندمج مع تعاونية أو عدة تعاونيات لها نفس الغرض أو غرض مكمل، أو أن تنفصل، أو تنضم إلى اتحاد تعاونيات، أو تتحول وفق الشروط والمساطر المنصوص عليها في الباب الثامن من القانون رقم 112.12.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 34 (أسباب الحل):</strong> تُحل التعاونية بانقضاء مدتها المحددة ما لم يتم تمديدها، أو بتحقيق غرضها أو استحالة تحقيقه، أو بقرار معلل من الجمع العام غير العادي، أو إذا انخفض عدد أعضائها عن الحد الأدنى القانوني (5 أعضاء) ولم تتم تسوية الوضعية خلال سنة واحدة، أو بحكم قضائي نهائي.
        </p>
        <p style="font-size: 13px; text-align: justify; margin: 6px 0;">
          <strong>المادة 35 (التصفية ومآل صافي الأصول):</strong> عند حل التعاونية، يعين الجمع العام غير العادي مصفياً أو عدة مصفين وتستمر الشخصية المعنوية للتعاونية طيلة فترة التصفية لإنجاز عملياتها. وبعد أداء الديون وتصفية الخصوم واسترجاع الأعضاء لقيمة حصصهم المحررة في حدود المتوفر دون تجاوز القيمة الاسمية، <strong>يُحظر توزيع الاحتياطي القانوني وصافي أصول التصفية على الأعضاء</strong>، بل يؤول وجوباً بقرار من الجمع العام إلى تعاونية أخرى ذات غرض مماثل أو إلى اتحاد تعاونيات أو إلى مكتب تنمية التعاون.
        </p>

        <p style="font-size: 14px; font-weight: bold; margin-top: 18px;">حرر بـ ${eCityPlace} في ${eAssemblyDate}</p>

        <h3 style="font-size: 15px; color: #1e3a8a; margin: 15px 0 8px 0;">لائحة وتوقيعات جميع الأعضاء المؤسسين (مصادق عليها):</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 18px;">
          <thead>
            <tr style="background-color: #1e3a8a; color: white;">
              <th style="border: 1px solid #475569; padding: 6px; width: 35px;">ر.ت</th>
              <th style="border: 1px solid #475569; padding: 6px;">الاسم الكامل</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 100px;">رقم البطاقة (CIN)</th>
              <th style="border: 1px solid #475569; padding: 6px;">العنوان الشخصي</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 55px;">الحصص</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 120px;">التوقيع</th>
            </tr>
          </thead>
          <tbody>
            ${foundersSignatures}
          </tbody>
        </table>

        <div style="margin-top: 18px; font-size: 13px;">
          <p style="margin: 0 0 6px 0; font-weight: bold;">تصريح بقبول المهام — المسير الأول للتعاونية:</p>
          <p style="margin: 0 0 28px 0; color: #334155;">أنا الموقع أسفله السيد <strong>${eManagerName}</strong> (CIN: <strong>${eManagerCin}</strong>)، أقر بموافقتي الصريحة على تعييني مسيراً أولاً لـ <strong>${eFullCoopTitle}</strong> لمدة <strong>${eManagerMandate}</strong> وألتزم باحترام مقتضيات هذا النظام الأساسي والقانون رقم 112.12.</p>
          <p style="margin: 0; text-align: left; font-weight: bold;">توقيع المسير (مصادق عليه): ...........................</p>
        </div>
      </div>
    `;
  }

  // Document 3: لائحة الأعضاء المؤسسين المكتتبين في رأس المال (متوافقة مع نموذج ODCO والقانون 112.12)
  function generateDoc3HTML(): string {
    const totalSubscribed = founders.reduce((acc, cur) => acc + (Number(cur.subscribedAmount) || 0), 0);
    const totalPaid = founders.reduce((acc, cur) => acc + (Number(cur.paidAmount) || 0), 0);
    const totalSharesCount = founders.reduce((acc, cur) => acc + (Number(cur.shares) || 0), 0);
    const paidPct = totalSubscribed > 0 ? Math.round((totalPaid / totalSubscribed) * 100) : 0;
    const safeCertRef = escapeHtml(nameCertRef.trim());
    const certSubtitle = safeCertRef
      ? `<p style="font-size: 12px; color: #334155; margin: 4px 0 0 0;">رقم شهادة المصادقة على التسمية (ODCO): <strong>${safeCertRef}</strong></p>`
      : '';
    const eCleanCoopName = escapeHtml(cleanCoopName);
    const eFullCoopTitle = escapeHtml(fullCoopTitle);
    const eHqAddress = escapeHtml(headquartersAddress);
    const eTerritorialScope = escapeHtml(territorialScope);
    const eCityPlace = escapeHtml(cityPlace);
    const eAssemblyDate = escapeHtml(assemblyDate);
    const eManagerName = escapeHtml(managerName);
    const eManagerCin = escapeHtml(managerCin);

    const rows = founders
      .map(
        (f, idx) => `
      <tr>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${idx + 1}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-weight: bold;">${escapeHtml(f.fullName)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.cin)}</td>
        <td style="border: 1px solid #475569; padding: 6px; font-size: 11.5px;">${escapeHtml(f.address)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px; font-size: 11.5px;">نقدية</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px; font-weight: bold;">${escapeHtml(f.shares)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.subscribedAmount)}</td>
        <td style="text-align: center; border: 1px solid #475569; padding: 6px;">${escapeHtml(f.paidAmount)}</td>
        <td style="border: 1px solid #475569; padding: 6px; width: 100px;"></td>
      </tr>
    `
      )
      .join('');

    return `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 1.6; color: #0f172a; max-width: 800px; margin: 0 auto;">
        <div style="text-align: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 16px;">
          <p style="font-size: 13px; color: #475569; margin: 0;">المملكة المغربية — ملف تأسيس تعاونية وفق القانون رقم 112.12 (نموذج السجل المحلي للتعاونيات وODCO)</p>
          <h1 style="font-size: 22px; font-weight: 800; color: #1e3a8a; margin: 8px 0 4px 0;">لائحة الأعضاء المؤسسين المكتتبين في رأس المال</h1>
          <p style="font-size: 16px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${eCleanCoopName}</p>
          ${certSubtitle}
        </div>

        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; margin-bottom: 12px; font-size: 12.5px; line-height: 1.75;">
          <div><strong>تسمية التعاونية:</strong> ${eFullCoopTitle} &nbsp;|&nbsp; <strong>القطاع والنشاط:</strong> الفلاحة (تربية الدواجن وتثمين المنتوجات الفلاحية)</div>
          <div><strong>المقر الاجتماعي:</strong> ${eHqAddress}</div>
          <div><strong>الدائرة الترابية / الإقليم:</strong> ${eTerritorialScope} &nbsp;|&nbsp; <strong>عدد الأعضاء المؤسسين:</strong> ${founders.length} أعضاء</div>
        </div>

        <div style="background-color: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; margin-bottom: 15px; font-size: 12.5px; display: flex; flex-wrap: wrap; justify-content: space-around; gap: 8px; font-weight: bold;">
          <span>رأس المال المكتتب به: <span style="color: #1e3a8a;">${totalSubscribed} درهم</span></span>
          <span>المحرر عند التأسيس: <span style="color: #047857;">${totalPaid} درهم (${paidPct}%)</span></span>
          <span>عدد الحصص: <span style="color: #1e3a8a;">${totalSharesCount} حصة</span></span>
          <span>القيمة الاسمية للحصة: <span style="color: #1e3a8a;">${escapeHtml(shareValue)} درهم</span></span>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 15px;">
          <thead>
            <tr style="background-color: #1e3a8a; color: white;">
              <th style="border: 1px solid #475569; padding: 6px; width: 30px;">ر.ت</th>
              <th style="border: 1px solid #475569; padding: 6px;">الاسم الكامل</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 85px;">رقم البطاقة (CIN)</th>
              <th style="border: 1px solid #475569; padding: 6px;">العنوان الشخصي</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 48px;">نوع الحصص</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 42px;">عدد الحصص</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 65px;">المكتتب (د.م)</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 65px;">المحرر (د.م)</th>
              <th style="border: 1px solid #475569; padding: 6px; width: 95px;">التوقيع</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr style="background-color: #e2e8f0; font-weight: bold;">
              <td colspan="5" style="text-align: center; border: 1px solid #475569; padding: 8px;">المجموع العام للاكتتاب والتحرير (حصص نقدية 100% — دون حصص عينية)</td>
              <td style="text-align: center; border: 1px solid #475569; padding: 8px;">${totalSharesCount}</td>
              <td style="text-align: center; border: 1px solid #475569; padding: 8px;">${totalSubscribed}</td>
              <td style="text-align: center; border: 1px solid #475569; padding: 8px;">${totalPaid}</td>
              <td style="border: 1px solid #475569; padding: 8px;"></td>
            </tr>
          </tbody>
        </table>

        <p style="font-size: 12.5px; text-align: justify; color: #334155; margin: 10px 0 18px 0;">
          <strong>إشهاد ومصادقة المسير:</strong> أشهد بصفتي مسير <strong>${eFullCoopTitle}</strong> (في طور التأسيس) بصحة ودقة كافة البيانات الواردة في هذه القائمة، وبأن جميع الأعضاء المؤسسين المذكورين أعلاه مستوفون للشروط القانونية للعضوية طبقاً للقانون رقم 112.12، وأن المبلغ الإجمالي المحرر (<strong>${totalPaid} درهم</strong>) يمثل ما لا يقل عن ربع رأس المال المكتتب به (25%) ومعدّ للإيداع بالحساب البنكي المجمد باسم التعاونية داخل الأجل القانوني.
        </p>

        <div style="margin-top: 20px; display: flex; justify-content: space-between; align-items: flex-start; font-size: 13.5px;">
          <div style="font-weight: bold;">
            حرر بـ ${eCityPlace} في ${eAssemblyDate}
          </div>
          <div style="text-align: center; min-width: 240px;">
            <p style="font-weight: bold; margin: 0 0 6px 0;">توقيع مسير التعاونية: ${eManagerName}</p>
            <p style="font-size: 12px; color: #475569; margin: 0 0 32px 0;">(CIN: ${eManagerCin} — مصادق عليه)</p>
          </div>
        </div>
      </div>
    `;
  }

  // Document 4: التزام بوضع مقر رهن الإشارة (أبيض وأسود فقط، نص خالص بدون أي جداول)
  function generateDoc4HTML(): string {
    const safePropRef = escapeHtml(propertyRef.trim());
    const safeCertRef = escapeHtml(nameCertRef.trim());
    const propertyRefClause = safePropRef
      ? ` (مرجع العقار / الشهادة: <strong>${safePropRef}</strong>)`
      : '';
    const nameCertClause = safeCertRef
      ? `، شهادة التسمية ODCO رقم: <strong>${safeCertRef}</strong>`
      : '';

    return `
      <div style="font-family: 'Times New Roman', Times, Arial, Tahoma, sans-serif; direction: rtl; text-align: right; line-height: 2.1; color: #000000; background-color: #ffffff; max-width: 750px; margin: 0 auto; padding: 30px 25px;">
        <div style="text-align: center; margin-bottom: 30px;">
          <p style="font-size: 16px; font-weight: bold; color: #000000; margin: 0 0 10px 0;">المملكة المغربية</p>
          <h1 style="font-size: 24px; font-weight: bold; color: #000000; margin: 10px 0; text-decoration: underline; text-underline-offset: 6px;">التزام بوضع مقر رهن الإشارة</h1>
        </div>

        <p style="font-size: 16px; font-weight: bold; color: #000000; margin-bottom: 10px;">أنا الموقع أسفله:</p>
        
        <div style="margin: 0 25px 22px 0; font-size: 15px; line-height: 2.2; color: #000000;">
          <p style="margin: 5px 0;">• <strong>الاسم الكامل:</strong> ${escapeHtml(ownerName)}</p>
          <p style="margin: 5px 0;">• <strong>رقم البطاقة الوطنية للتعريف (CIN):</strong> ${escapeHtml(ownerCin)}</p>
          <p style="margin: 5px 0;">• <strong>الساكن بـ:</strong> ${escapeHtml(ownerAddress)}</p>
          <p style="margin: 5px 0;">• <strong>الصفة القانونية:</strong> ${escapeHtml(ownerCapacity)}</p>
        </div>

        <p style="font-size: 15px; text-align: justify; margin-bottom: 22px; line-height: 2.15; color: #000000;">
          أصرح وألتزم على شرفي وتحت كامل مسؤوليتي القانونية، بصفتي <strong>${escapeHtml(ownerCapacity)}</strong> للعقار / المحل الكائن بـ: <strong>${escapeHtml(headquartersAddress)}</strong>${propertyRefClause}، بأنني أضع هذا المحل رهن إشارة <strong>${escapeHtml(fullCoopTitle)}</strong> (في طور التأسيس${nameCertClause})، والممثلة قانوناً من طرف مسيرها السيد <strong>${escapeHtml(managerName)}</strong> الحامل للبطاقة الوطنية للتعريف رقم <strong>${escapeHtml(managerCin)}</strong>، وذلك بصفة <strong>مجانية</strong> وابتداءً من تاريخ تأسيسها ولمدة غير محدودة، قصد اتخاذه مقراً اجتماعياً وإدارياً لها ولمراسلاتها، وعقد اجتماعات أجهزتها المسيرة، ومزاولة أنشطتها الفلاحية المنصوص عليها في نظامها الأساسي.
        </p>

        <p style="font-size: 15px; text-align: justify; margin-bottom: 40px; line-height: 2.15; color: #000000;">
          وقد سُلّم هذا الالتزام للمعني بالأمر للإدلاء به عند الحاجة لدى السلطات المحلية، ومكتب تنمية التعاون (ODCO)، وكتابة الضبط بالمحكمة الابتدائية (السجل المحلي للتعاونيات)، وإدارة الضرائب، وكافة المصالح والإدارات العمومية والمؤسسات البنكية المختصة.
        </p>

        <div style="margin-top: 45px;">
          <div style="float: right; font-size: 15px; font-weight: bold; color: #000000; padding-top: 10px;">
            حرر بـ: ${escapeHtml(cityPlace)} في ${escapeHtml(assemblyDate)}
          </div>
          <div style="float: left; text-align: center; width: 260px; min-height: 120px; box-sizing: border-box;">
            <p style="font-size: 15px; font-weight: bold; margin: 0 0 8px 0; color: #000000;">إمضاء المصرح (مصادق عليه)</p>
          </div>
          <div style="clear: both;"></div>
        </div>
      </div>
    `;
  }

  // Combine All 4 Documents into a single complete packet
  function generateCompleteDossierHTML(): string {
    return `
      <div style="font-family: Arial, Tahoma, sans-serif; direction: rtl; text-align: right;">
        <div style="text-align: center; border-bottom: 3px double #1e3a8a; padding-bottom: 20px; margin-bottom: 30px;">
          <p style="font-size: 16px; color: #475569; margin: 0;">المملكة المغربية — القانون رقم 112.12 المتعلق بالتعاونيات</p>
          <h1 style="font-size: 28px; font-weight: 900; color: #1e3a8a; margin: 12px 0;">الملف القانوني الكامل لتأسيس التعاونية</h1>
          <p style="font-size: 20px; font-weight: bold; color: #0284c7; margin: 0;">تعاونية: ${escapeHtml(cleanCoopName)}</p>
          <p style="font-size: 13px; color: #64748b; margin-top: 8px;">يضم: محضر الجمع العام + النظام الأساسي + لائحة المكتتبين + التزام المقر</p>
        </div>

        <!-- الوثيقة 1 -->
        ${generateDoc1HTML()}
        <div style="page-break-after: always; margin: 40px 0; border-top: 2px dashed #94a3b8; padding-top: 20px;"></div>

        <!-- الوثيقة 2 -->
        ${generateDoc2HTML()}
        <div style="page-break-after: always; margin: 40px 0; border-top: 2px dashed #94a3b8; padding-top: 20px;"></div>

        <!-- الوثيقة 3 -->
        ${generateDoc3HTML()}
        <div style="page-break-after: always; margin: 40px 0; border-top: 2px dashed #94a3b8; padding-top: 20px;"></div>

        <!-- الوثيقة 4 -->
        ${generateDoc4HTML()}
      </div>
    `;
  }

  // --- Handlers: Word Download (.doc) ---
  function downloadAsWord(filename: string, title: string, htmlBody: string) {
    const safeBody = sanitizeCooperativeHtml(htmlBody);
    const fullHtml = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <title>${escapeHtml(title)}</title>
        <style>
          body {
            font-family: 'Arial', 'Segoe UI', Tahoma, sans-serif;
            direction: rtl;
            text-align: right;
            padding: 24px;
            line-height: 1.6;
          }
          h1, h2, h3 { color: #1e3a8a; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; margin-bottom: 15px; }
          th, td { border: 1px solid #64748b; padding: 7px 10px; text-align: right; font-size: 12px; }
          th { background-color: #f1f5f9; font-weight: bold; }
          .page-break { page-break-before: always; }
        </style>
      </head>
      <body>
        <div class="Section1">
          ${safeBody}
        </div>
      </body>
      </html>
    `;

    const blob = new Blob(['\ufeff', fullHtml], { type: 'application/msword;charset=utf-8' });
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
      @page { size: A4; margin: 18mm 15mm; }
      body {
        font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
        direction: rtl;
        text-align: right;
        line-height: 1.6;
        color: #0f172a;
        background: white;
        padding: 10px;
      }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; }
      th, td { border: 1px solid #475569; padding: 6px 10px; text-align: right; }
      @media print {
        body { padding: 0; }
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
      staticDoc: '/documents/cooperative/01-محضر-الجمع-العام-التأسيسي.doc',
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
      staticDoc: '/documents/cooperative/02-النظام-الأساسي-للتعاونية.doc',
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
      staticDoc: '/documents/cooperative/03-لائحة-المؤسسين-والمكتتبين.doc',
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
      staticDoc: '/documents/cooperative/04-التزام-بوضع-مقر-رهن-الإشارة.doc',
    },
  ];

  return (
    <div className="space-y-6">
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
              جميع الوثائق القانونية المطلوبة لتأسيس <strong>{fullCoopTitle}</strong> مفصولة وجاهزة للتحميل الفوري
              بصيغة <strong>Word (.doc)</strong> قابلة للتعديل أو <strong>للطباعة الرسمية المباشرة (PDF)</strong> في 5 نسخ لكل وثيقة.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/documents/cooperative/ملف-تأسيس-تعاونية-مراعي-الوادي-الكامل.doc"
              download
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-indigo-700/80 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition border border-indigo-400/30 shadow-sm"
              title="تحميل الملف الأصلي كما هو بصيغة Word"
            >
              <FolderDown className="w-4 h-4 text-indigo-200" />
              القالب الأصلي (.doc)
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
          <div className="flex items-center gap-2">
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
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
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
            <label className="block font-bold text-slate-700 mb-1">المسير القانوني المعين</label>
            <input
              type="text"
              value={managerName}
              onChange={e => setManagerName(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">رقم بطاقة المسير (CIN)</label>
            <input
              type="text"
              value={managerCin}
              onChange={e => setManagerCin(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg bg-white font-semibold text-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">مدة انتداب المسير (أقصاها 3 سنوات)</label>
            <input
              type="text"
              value={managerMandate}
              onChange={e => setManagerMandate(e.target.value)}
              placeholder="مثال: 3 سنوات"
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
              disabled={saveStatus === 'saving'}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              حفظ اللائحة في قاعدة البيانات
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="p-2.5 w-12 text-center">ر.ت</th>
                <th className="p-2.5">الاسم الكامل</th>
                <th className="p-2.5">رقم البطاقة (CIN)</th>
                <th className="p-2.5">العنوان الشخصي</th>
                <th className="p-2.5 w-20 text-center">عدد الحصص</th>
                <th className="p-2.5 w-24 text-center">المكتتب (د.م)</th>
                <th className="p-2.5 w-24 text-center">المحرر (د.م)</th>
                <th className="p-2.5">الصفة</th>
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
                      className="w-full px-2 py-1 border rounded bg-white font-semibold text-slate-800"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={f.cin}
                      onChange={e => updateFounder(f.id, 'cin', e.target.value)}
                      className="w-full px-2 py-1 border rounded bg-white text-center font-mono"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={f.address}
                      onChange={e => updateFounder(f.id, 'address', e.target.value)}
                      className="w-full px-2 py-1 border rounded bg-white text-slate-600"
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
