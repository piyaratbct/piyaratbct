import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, uploadString, getDownloadURL, deleteObject } from 'firebase/storage';
import { db, storage, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile } from '../lib/imageUtils';

export const DEFAULT_SCHOOL_NAME = 'โรงเรียนศิริมงคลศึกษา บางบัวทอง';
export const DEFAULT_SCHOOL_NAME_EN = 'SIRIMONGKOLSUKSA BANGBUATHONG SCHOOL';
export const DEFAULT_SCHOOL_LOGO_URL =
  'https://lh3.googleusercontent.com/d/1D4vTEwUZf9twSndugG7kUIn30OBUR3jH';

const BRANDING_CACHE_KEY = 'school_branding_cache_v1';
const LEGACY_LOGO_CACHE_KEY = 'school_custom_logo';

interface CachedBranding {
  rawSchoolName?: string;
  rawSchoolNameEn?: string;
  customLogo?: string | null;
  schoolSubDistrict?: string;
  schoolDistrict?: string;
  schoolProvince?: string;
}

export interface SchoolConfigContextValue {
  /** Display-ready Thai school name (falls back to default if unset) */
  schoolName: string;
  /** Compact Thai school name without leading "โรงเรียน" prefix for narrow headers */
  shortSchoolName: string;
  /** Thai school name guaranteed to start with "โรงเรียน" if non-empty (for formal reports) */
  schoolNameWithPrefix: string;
  /** Raw Thai school name saved in Firestore */
  rawSchoolName: string;
  /** Display-ready English school name (empty if user set a custom Thai school name with no English name) */
  schoolNameEn: string;
  /** Raw English school name saved in Firestore */
  rawSchoolNameEn: string;
  /** Custom logo URL/dataURL if uploaded, otherwise null */
  customLogo: string | null;
  /** Resolved logo URL (customLogo || DEFAULT_SCHOOL_LOGO_URL) */
  logoUrl: string;
  schoolSubDistrict: string;
  schoolDistrict: string;
  schoolProvince: string;
  isLoaded: boolean;
  uploadSchoolLogo: (file: File) => Promise<string>;
  uploadSchoolLogoDataUrl: (dataUrl: string) => Promise<string>;
  resetSchoolLogo: () => Promise<void>;
}

function readInitialCache(): CachedBranding {
  try {
    const raw = localStorage.getItem(BRANDING_CACHE_KEY);
    if (raw) {
      return JSON.parse(raw) as CachedBranding;
    }
    const legacyLogo = localStorage.getItem(LEGACY_LOGO_CACHE_KEY);
    if (legacyLogo) {
      return { customLogo: legacyLogo };
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function persistCache(data: CachedBranding) {
  try {
    localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(data));
    if (data.customLogo) {
      localStorage.setItem(LEGACY_LOGO_CACHE_KEY, data.customLogo);
    } else {
      localStorage.removeItem(LEGACY_LOGO_CACHE_KEY);
    }
  } catch {
    // ignore quota/sandbox errors
  }
}

export function formatSchoolNameDisplay(raw?: string): string {
  const trimmed = (raw || '').trim();
  return trimmed || DEFAULT_SCHOOL_NAME;
}

export function formatSchoolNameWithPrefix(raw?: string): string {
  const display = formatSchoolNameDisplay(raw);
  if (
    display.startsWith('โรงเรียน') ||
    display.startsWith('วิทยาลัย') ||
    display.startsWith('ศูนย์') ||
    display.startsWith('สถานศึกษา')
  ) {
    return display;
  }
  return `โรงเรียน${display}`;
}

export function formatShortSchoolName(raw?: string): string {
  const display = formatSchoolNameDisplay(raw);
  return display.replace(/^โรงเรียน\s*/, '').trim() || display;
}

const defaultContextValue: SchoolConfigContextValue = {
  schoolName: DEFAULT_SCHOOL_NAME,
  shortSchoolName: formatShortSchoolName(DEFAULT_SCHOOL_NAME),
  schoolNameWithPrefix: DEFAULT_SCHOOL_NAME,
  rawSchoolName: '',
  schoolNameEn: DEFAULT_SCHOOL_NAME_EN,
  rawSchoolNameEn: '',
  customLogo: null,
  logoUrl: DEFAULT_SCHOOL_LOGO_URL,
  schoolSubDistrict: '',
  schoolDistrict: '',
  schoolProvince: '',
  isLoaded: false,
  uploadSchoolLogo: async () => DEFAULT_SCHOOL_LOGO_URL,
  uploadSchoolLogoDataUrl: async () => DEFAULT_SCHOOL_LOGO_URL,
  resetSchoolLogo: async () => {},
};

const SchoolConfigContext = createContext<SchoolConfigContextValue>(defaultContextValue);

export const SchoolConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => readInitialCache(), []);
  const [rawSchoolName, setRawSchoolName] = useState<string>(initial.rawSchoolName || '');
  const [rawSchoolNameEn, setRawSchoolNameEn] = useState<string>(initial.rawSchoolNameEn || '');
  const [customLogo, setCustomLogo] = useState<string | null>(initial.customLogo ?? null);
  const [schoolSubDistrict, setSchoolSubDistrict] = useState<string>(initial.schoolSubDistrict || '');
  const [schoolDistrict, setSchoolDistrict] = useState<string>(initial.schoolDistrict || '');
  const [schoolProvince, setSchoolProvince] = useState<string>(initial.schoolProvince || '');
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      doc(db, 'config', 'school'),
      (docSnap) => {
        if (docSnap.exists()) {
          const d = docSnap.data();
          const nextName = typeof d.schoolName === 'string' ? d.schoolName : '';
          const nextNameEn = typeof d.schoolNameEn === 'string' ? d.schoolNameEn : '';
          const nextLogo = typeof d.customLogo === 'string' && d.customLogo.trim() ? d.customLogo : null;
          const nextSub = typeof d.schoolSubDistrict === 'string' ? d.schoolSubDistrict : '';
          const nextDist = typeof d.schoolDistrict === 'string' ? d.schoolDistrict : '';
          const nextProv = typeof d.schoolProvince === 'string' ? d.schoolProvince : '';

          setRawSchoolName(nextName);
          setRawSchoolNameEn(nextNameEn);
          setCustomLogo(nextLogo);
          setSchoolSubDistrict(nextSub);
          setSchoolDistrict(nextDist);
          setSchoolProvince(nextProv);
          persistCache({
            rawSchoolName: nextName,
            rawSchoolNameEn: nextNameEn,
            customLogo: nextLogo,
            schoolSubDistrict: nextSub,
            schoolDistrict: nextDist,
            schoolProvince: nextProv,
          });
        }
        setIsLoaded(true);
      },
      (err) => {
        console.warn('Could not subscribe to school branding config:', err);
        setIsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  const schoolName = useMemo(() => formatSchoolNameDisplay(rawSchoolName), [rawSchoolName]);
  const shortSchoolName = useMemo(() => formatShortSchoolName(rawSchoolName), [rawSchoolName]);
  const schoolNameWithPrefix = useMemo(
    () => formatSchoolNameWithPrefix(rawSchoolName),
    [rawSchoolName]
  );

  // If the school changed its Thai name away from default and left English name blank,
  // avoid showing the old school's English name underneath.
  const schoolNameEn = useMemo(() => {
    const trimmedEn = rawSchoolNameEn.trim();
    if (trimmedEn) return trimmedEn;
    const trimmedTh = rawSchoolName.trim();
    if (!trimmedTh || trimmedTh === DEFAULT_SCHOOL_NAME) {
      return DEFAULT_SCHOOL_NAME_EN;
    }
    return '';
  }, [rawSchoolName, rawSchoolNameEn]);

  const logoUrl = customLogo || DEFAULT_SCHOOL_LOGO_URL;

  // Keep browser tab title synced with the school name
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = `LessonLog - ${schoolName}`;
    }
  }, [schoolName]);

  const uploadSchoolLogo = useCallback(async (file: File): Promise<string> => {
    const compressed = await compressImageFile(file, {
      maxDimension: 512,
      maxSizeMB: 0.25,
      quality: 0.88,
      preferWebP: true,
    });

    let finalUrl = compressed.dataUrl;
    try {
      if (storage) {
        const ext = compressed.contentType === 'image/webp' ? 'webp' : 'jpg';
        const storageRef = ref(storage, `school/custom_logo_${Date.now()}.${ext}`);
        await uploadBytes(storageRef, compressed.blob, {
          contentType: compressed.contentType,
          cacheControl: 'public,max-age=31536000',
        });
        finalUrl = await getDownloadURL(storageRef);
      }
    } catch (storageErr) {
      console.warn('Storage upload unavailable for school logo, falling back to compressed image:', storageErr);
    }

    try {
      await setDoc(doc(db, 'config', 'school'), { customLogo: finalUrl }, { merge: true });
      setCustomLogo(finalUrl);
      return finalUrl;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'config/school');
      throw err;
    }
  }, []);

  const uploadSchoolLogoDataUrl = useCallback(async (dataUrl: string): Promise<string> => {
    let finalUrl = dataUrl;
    try {
      if (storage) {
        const storageRef = ref(storage, `school/custom_logo_${Date.now()}.png`);
        await uploadString(storageRef, dataUrl, 'data_url');
        finalUrl = await getDownloadURL(storageRef);
      }
    } catch (storageErr) {
      console.warn('Storage uploadString unavailable for school logo, falling back to dataUrl:', storageErr);
    }

    try {
      await setDoc(doc(db, 'config', 'school'), { customLogo: finalUrl }, { merge: true });
      setCustomLogo(finalUrl);
      return finalUrl;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'config/school');
      throw err;
    }
  }, []);

  const resetSchoolLogo = useCallback(async (): Promise<void> => {
    try {
      if (customLogo && customLogo.includes('firebasestorage.googleapis.com') && storage) {
        const storageRef = ref(storage, customLogo);
        await deleteObject(storageRef).catch(() => {});
      }
      await setDoc(doc(db, 'config', 'school'), { customLogo: null }, { merge: true });
      setCustomLogo(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'config/school');
      throw err;
    }
  }, [customLogo]);

  const value = useMemo<SchoolConfigContextValue>(
    () => ({
      schoolName,
      shortSchoolName,
      schoolNameWithPrefix,
      rawSchoolName,
      schoolNameEn,
      rawSchoolNameEn,
      customLogo,
      logoUrl,
      schoolSubDistrict,
      schoolDistrict,
      schoolProvince,
      isLoaded,
      uploadSchoolLogo,
      uploadSchoolLogoDataUrl,
      resetSchoolLogo,
    }),
    [
      schoolName,
      shortSchoolName,
      schoolNameWithPrefix,
      rawSchoolName,
      schoolNameEn,
      rawSchoolNameEn,
      customLogo,
      logoUrl,
      schoolSubDistrict,
      schoolDistrict,
      schoolProvince,
      isLoaded,
      uploadSchoolLogo,
      uploadSchoolLogoDataUrl,
      resetSchoolLogo,
    ]
  );

  return (
    <SchoolConfigContext.Provider value={value}>
      {children}
    </SchoolConfigContext.Provider>
  );
};

export function useSchoolConfig(): SchoolConfigContextValue {
  return useContext(SchoolConfigContext);
}
