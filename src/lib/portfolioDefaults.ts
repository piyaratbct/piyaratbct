import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  PortfolioSectionConfig,
  PortfolioThemeColor,
  SchoolPortfolioTemplate,
  Teacher,
} from '../types';
import { storage } from './firebase';
import { compressImageFile } from './imageUtils';
import { getRoleDefinition, hasAnyRole } from './roleUtils';

export const DEFAULT_SCHOOL_EMBLEM_URL =
  'https://lh3.googleusercontent.com/d/1D4vTEwUZf9twSndugG7kUIn30OBUR3jH';

export const DEFAULT_PORTFOLIO_SECTIONS: PortfolioSectionConfig[] = [
  {
    id: 'cover-profile',
    titleTh: 'หน้าปกและประวัติส่วนตัวนักเรียน',
    titleEn: 'Cover & Personal Profile',
    description:
      'แสดงข้อมูลพื้นฐาน รูปประจำตัว และตราโรงเรียนอัตโนมัติจากทะเบียนนักเรียนสำหรับหน้าปกและหน้าประวัติ',
    type: 'cover_profile',
    order: 0,
    enabled: true,
    isDefault: true,
  },
  {
    id: 'work-gallery',
    titleTh: 'ผลงานและชิ้นงานเด่น',
    titleEn: 'Featured Works & Projects',
    description:
      'รวบรวมภาพถ่ายชิ้นงาน โครงงาน ศิลปะ ใบงานดีเด่น และพัฒนาการเรียนรู้ในรายวิชาต่างๆ พร้อมบันทึกคำบรรยายจากครูผู้สอน',
    type: 'work_gallery',
    order: 1,
    enabled: true,
    isDefault: true,
  },
  {
    id: 'activities-awards',
    titleTh: 'กิจกรรมและเกียรติบัตร / รางวัลที่ได้รับ',
    titleEn: 'Activities, Certificates & Awards',
    description:
      'บันทึกภาพกิจกรรมจิตอาสา กีฬา ดนตรี การแข่งขันทักษะวิชาการ เกียรติบัตร และความภาคภูมิใจของนักเรียน',
    type: 'activities_awards',
    order: 2,
    enabled: true,
    isDefault: true,
  },
];

export const DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE: SchoolPortfolioTemplate = {
  id: 'portfolioTemplate',
  schoolNameTh: 'โรงเรียนศิริมงคลศึกษา บางบัวทอง',
  schoolNameEn: 'SIRIMONGKOLSUKSA BANGBUATHONG SCHOOL',
  coverTitleTh: 'แฟ้มสะสมผลงานนักเรียน',
  coverTitleEn: 'STUDENT PORTFOLIO',
  motto: 'เรียนรู้ด้วยความสุข พัฒนาศักยภาพรอบด้าน ก้าวสู่ความเป็นเลิศอย่างยั่งยืน',
  themeColor: 'navy',
  coverStyle: 'classic',
  showSchoolEmblem: true,
  footerNote: 'เอกสารแฟ้มสะสมผลงานนักเรียน • จัดทำโดยระบบสารสนเทศโรงเรียน',
  sections: DEFAULT_PORTFOLIO_SECTIONS,
};

export interface PortfolioThemeTokens {
  id: PortfolioThemeColor;
  labelTh: string;
  hexPrimary: string;
  hexDark: string;
  hexSoft: string;
  hexBorder: string;
  bgSolid: string;
  bgSolidHover: string;
  bgSoft: string;
  textPrimary: string;
  borderAccent: string;
  ringAccent: string;
}

export const PORTFOLIO_THEME_MAP: Record<PortfolioThemeColor, PortfolioThemeTokens> = {
  navy: {
    id: 'navy',
    labelTh: 'น้ำเงินกรมท่าโรงเรียน',
    hexPrimary: '#1E3A8A',
    hexDark: '#0F172A',
    hexSoft: '#EFF6FF',
    hexBorder: '#BFDBFE',
    bgSolid: 'bg-[#1E3A8A]',
    bgSolidHover: 'hover:bg-[#172554]',
    bgSoft: 'bg-[#EFF6FF]',
    textPrimary: 'text-[#1E3A8A]',
    borderAccent: 'border-[#BFDBFE]',
    ringAccent: 'focus:ring-[#1E3A8A]',
  },
  emerald: {
    id: 'emerald',
    labelTh: 'เขียวมรกตวิชาการ',
    hexPrimary: '#047857',
    hexDark: '#064E3B',
    hexSoft: '#ECFDF5',
    hexBorder: '#A7F3D0',
    bgSolid: 'bg-[#047857]',
    bgSolidHover: 'hover:bg-[#065F46]',
    bgSoft: 'bg-[#ECFDF5]',
    textPrimary: 'text-[#047857]',
    borderAccent: 'border-[#A7F3D0]',
    ringAccent: 'focus:ring-[#047857]',
  },
  indigo: {
    id: 'indigo',
    labelTh: 'ครามร่วมสมัย',
    hexPrimary: '#4338CA',
    hexDark: '#312E81',
    hexSoft: '#EEF2FF',
    hexBorder: '#C7D2FE',
    bgSolid: 'bg-[#4338CA]',
    bgSolidHover: 'hover:bg-[#3730A3]',
    bgSoft: 'bg-[#EEF2FF]',
    textPrimary: 'text-[#4338CA]',
    borderAccent: 'border-[#C7D2FE]',
    ringAccent: 'focus:ring-[#4338CA]',
  },
  crimson: {
    id: 'crimson',
    labelTh: 'แดงเลือดหมูเกียรติยศ',
    hexPrimary: '#9F1239',
    hexDark: '#881337',
    hexSoft: '#FFF1F2',
    hexBorder: '#FECDD3',
    bgSolid: 'bg-[#9F1239]',
    bgSolidHover: 'hover:bg-[#881337]',
    bgSoft: 'bg-[#FFF1F2]',
    textPrimary: 'text-[#9F1239]',
    borderAccent: 'border-[#FECDD3]',
    ringAccent: 'focus:ring-[#9F1239]',
  },
  amber: {
    id: 'amber',
    labelTh: 'ทองอำพันคลาสสิก',
    hexPrimary: '#B45309',
    hexDark: '#78350F',
    hexSoft: '#FFFBEB',
    hexBorder: '#FDE68A',
    bgSolid: 'bg-[#B45309]',
    bgSolidHover: 'hover:bg-[#92400E]',
    bgSoft: 'bg-[#FFFBEB]',
    textPrimary: 'text-[#B45309]',
    borderAccent: 'border-[#FDE68A]',
    ringAccent: 'focus:ring-[#B45309]',
  },
};

export function getPortfolioTheme(color?: PortfolioThemeColor): PortfolioThemeTokens {
  return PORTFOLIO_THEME_MAP[color || 'navy'] || PORTFOLIO_THEME_MAP.navy;
}

export function normalizeSchoolTemplate(
  raw?: Partial<SchoolPortfolioTemplate> | null
): SchoolPortfolioTemplate {
  const base = DEFAULT_SCHOOL_PORTFOLIO_TEMPLATE;
  const rawSections = Array.isArray(raw?.sections) && raw!.sections.length > 0
    ? raw!.sections
    : base.sections;

  const sortedSections = [...rawSections]
    .map((sec, idx) => ({
      id: sec.id || `section-${idx}`,
      titleTh: sec.titleTh || 'หมวดหมู่ผลงาน',
      titleEn: sec.titleEn || 'Portfolio Section',
      description: sec.description || '',
      type: sec.type || 'custom_notes',
      order: typeof sec.order === 'number' ? sec.order : idx,
      enabled: sec.enabled !== false,
      isDefault: !!sec.isDefault,
    }))
    .sort((a, b) => a.order - b.order);

  return {
    ...base,
    ...raw,
    themeColor: raw?.themeColor && PORTFOLIO_THEME_MAP[raw.themeColor] ? raw.themeColor : base.themeColor,
    coverStyle: raw?.coverStyle === 'modern' ? 'modern' : 'classic',
    showSchoolEmblem: raw?.showSchoolEmblem !== false,
    sections: sortedSections,
  };
}

export function canEditPortfolioTemplate(teacher?: Teacher | null): boolean {
  if (!teacher) return false;
  if (teacher.email === 'piyarat.bct@gmail.com') return true;
  return hasAnyRole(teacher, ['admin', 'academic']);
}

export function canContributePortfolio(teacher?: Teacher | null): boolean {
  if (!teacher) return false;
  if (teacher.email === 'piyarat.bct@gmail.com') return true;
  return hasAnyRole(teacher, ['teacher', 'special_teacher', 'academic', 'deputy', 'admin']);
}

export function canManagePortfolioEntry(
  teacher: Teacher | null | undefined,
  entryCreatorId?: string
): boolean {
  if (!teacher) return false;
  if (teacher.email === 'piyarat.bct@gmail.com') return true;
  if (hasAnyRole(teacher, ['admin', 'academic', 'deputy'])) return true;
  return Boolean(entryCreatorId && teacher.id === entryCreatorId);
}

export function getRoleDisplayLabel(role?: string | string[]): string {
  if (Array.isArray(role)) {
    const labels = role.map((r) => getRoleDefinition(r).shortLabel);
    return labels.length > 0 ? labels.join(' / ') : 'ครูผู้สอน';
  }
  if (!role) return 'ครูผู้สอน';
  if (role.includes(' / ') || role.includes(',')) {
    return role
      .split(/\s*[\/,]\s*/)
      .filter(Boolean)
      .map((part) => {
        const def = getRoleDefinition(part);
        return def.id === part ? def.shortLabel : part;
      })
      .join(' / ');
  }
  const def = getRoleDefinition(role);
  return def.id === role ? def.shortLabel : role;
}

export function formatThaiShortDate(dateStr?: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  const thaiMonths = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
  ];
  return `${date.getDate()} ${thaiMonths[date.getMonth()]} ${date.getFullYear() + 543}`;
}

export function formatThaiFullDate(dateStr?: string): string {
  if (!dateStr || dateStr === 'ไม่ระบุ') return 'ไม่ระบุ';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  const thaiMonths = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
  ];
  return `${date.getDate()} ${thaiMonths[date.getMonth()]} ${date.getFullYear() + 543}`;
}

/**
 * Compresses a portfolio image client-side (~1200px max, <=150KB WebP/JPEG)
 * and attempts to upload it to Firebase Storage. If Storage is unavailable
 * or blocked by CORS/rules, seamlessly falls back to the compressed data URL
 * so teachers never lose their upload.
 */
export async function uploadPortfolioImage(
  file: File,
  studentId: string,
  entryId: string,
  index: number
): Promise<{ url: string; storagePath?: string; sizeKB: number }> {
  const compressed = await compressImageFile(file, {
    maxWidth: 1200,
    maxHeight: 1200,
    maxSizeMB: 0.14, // ~140KB max per photo, safe for up to 4 photos even in Firestore fallback
    quality: 0.82,
    preferWebP: true,
  });

  const ext = compressed.contentType === 'image/webp' ? 'webp' : 'jpg';
  const safeStudentId = studentId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const storagePath = `portfolios/${safeStudentId}/${entryId}_${Date.now()}_${index}.${ext}`;

  if (storage) {
    try {
      const storageRef = ref(storage, storagePath);
      const uploadPromise = uploadBytes(storageRef, compressed.blob, {
        contentType: compressed.contentType,
      }).then((snap) => getDownloadURL(snap.ref));

      // Guard against hung storage connections in sandboxed previews (6s timeout)
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Storage upload timeout')), 6000)
      );

      const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
      return {
        url: downloadUrl,
        storagePath,
        sizeKB: Math.round(compressed.sizeBytes / 1024),
      };
    } catch (err) {
      console.warn('Firebase Storage upload unavailable, using compressed image fallback:', err);
    }
  }

  return {
    url: compressed.dataUrl,
    sizeKB: Math.round(compressed.sizeBytes / 1024),
  };
}
