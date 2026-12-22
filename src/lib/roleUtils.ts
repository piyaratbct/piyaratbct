import type { Teacher, UserRole } from '../types';

export interface RoleDefinition {
  id: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  badgeStyle: string;
  priority: number; // lower = higher priority
}

export const ALL_USER_ROLES: RoleDefinition[] = [
  {
    id: 'admin',
    label: 'ผู้ดูแลระบบสูงสุด (Admin)',
    shortLabel: 'ผู้ดูแลระบบ',
    description: 'ควบคุมระบบทั้งหมด จัดการบัญชีและสิทธิ์บุคลากร',
    badgeStyle: 'bg-violet-50 text-violet-700 border-violet-200',
    priority: 1,
  },
  {
    id: 'deputy',
    label: 'รองผู้อำนวยการ',
    shortLabel: 'รองผู้อำนวยการ',
    description: 'อนุมัติแผนการสอน ตรวจบันทึกหลังสอน และดูรายงานภาพรวม/SAR',
    badgeStyle: 'bg-pink-50 text-pink-700 border-pink-200',
    priority: 2,
  },
  {
    id: 'academic',
    label: 'ฝ่ายวิชาการ',
    shortLabel: 'ฝ่ายวิชาการ',
    description: 'ตรวจแผนการสอน จัดหลักสูตร/ตารางสอน วัดผล และติดตาม SAR',
    badgeStyle: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    priority: 3,
  },
  {
    id: 'discipline',
    label: 'ฝ่ายปกครอง',
    shortLabel: 'ฝ่ายปกครอง',
    description: 'ดูแลพฤติกรรม ระเบียบวินัย และติดตามสถิติการมาเรียน',
    badgeStyle: 'bg-amber-50 text-amber-700 border-amber-200',
    priority: 4,
  },
  {
    id: 'staff',
    label: 'เจ้าหน้าที่ธุรการ',
    shortLabel: 'ธุรการ/เจ้าหน้าที่',
    description: 'รับสมัครนักเรียน จัดการทะเบียนข้อมูล และประสานงานเอกสาร',
    badgeStyle: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    priority: 5,
  },
  {
    id: 'teacher',
    label: 'คุณครูผู้สอน',
    shortLabel: 'ครูผู้สอน',
    description: 'จัดการเรียนการสอน เช็กชื่อ ประเมินผล และดูแลนักเรียนในชั้นเรียน',
    badgeStyle: 'bg-sky-50 text-sky-700 border-sky-200',
    priority: 6,
  },
  {
    id: 'special_teacher',
    label: 'ครูพิเศษ',
    shortLabel: 'ครูพิเศษ',
    description: 'สอนรายวิชาพิเศษ/วิทยากร บันทึกคะแนนและผลงานในรายวิชาที่รับผิดชอบ',
    badgeStyle: 'bg-teal-50 text-teal-700 border-teal-200',
    priority: 7,
  },
];

export const VALID_ROLE_IDS: UserRole[] = ALL_USER_ROLES.map((r) => r.id);

const ROLE_DEF_MAP: Record<UserRole, RoleDefinition> = ALL_USER_ROLES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<UserRole, RoleDefinition>
);

export function isValidUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (VALID_ROLE_IDS as string[]).includes(value);
}

/**
 * Returns the normalized, deduplicated ordered array of roles held by a user:
 * - Index 0 (`roles[0]`) is ALWAYS the explicit Primary Role (บทบาทหลัก), matching `user.role`.
 * - Index 1..n (`roles.slice(1)`) are Secondary Roles (บทบาทรอง), preserving assignment order.
 * Fully backwards-compatible with legacy documents that only have `role` (string).
 */
export function getUserRoles(
  user?: Pick<Teacher, 'role' | 'roles'> | null
): UserRole[] {
  if (!user) return [];

  const ordered: UserRole[] = [];
  const seen = new Set<UserRole>();

  const pushUnique = (r: unknown) => {
    if (isValidUserRole(r) && !seen.has(r)) {
      seen.add(r);
      ordered.push(r);
    }
  };

  const hasRolesArray = Array.isArray(user.roles) && user.roles.length > 0;

  if (hasRolesArray) {
    // Keep explicit `user.role` as index 0 (Primary Role) if it belongs to `user.roles`
    if (isValidUserRole(user.role) && user.roles!.includes(user.role)) {
      pushUnique(user.role);
    }
    user.roles!.forEach((r) => pushUnique(r));
  } else if (isValidUserRole(user.role)) {
    pushUnique(user.role);
  }

  if (ordered.length === 0) {
    ordered.push('teacher');
  }

  return ordered;
}

/**
 * Normalizes a Primary Role (บทบาทหลัก) + optional Secondary Roles (บทบาทรอง) into
 * a deduplicated ordered payload where `role === roles[0]` (Primary Role) and
 * `roles.slice(1)` are Secondary Roles. Adding a 2nd+ role never overrides the Primary Role.
 */
export function normalizeRolesPayload(
  roles: UserRole[],
  preferredPrimary?: UserRole
): {
  role: UserRole;
  roles: UserRole[];
} {
  const ordered: UserRole[] = [];
  const seen = new Set<UserRole>();

  const pushUnique = (r: unknown) => {
    if (isValidUserRole(r) && !seen.has(r)) {
      seen.add(r);
      ordered.push(r);
    }
  };

  if (preferredPrimary && isValidUserRole(preferredPrimary)) {
    pushUnique(preferredPrimary);
  }
  roles.forEach((r) => pushUnique(r));

  if (ordered.length === 0) {
    ordered.push('teacher');
  }

  return {
    role: ordered[0],
    roles: ordered,
  };
}

/**
 * Returns the explicit Primary Role (บทบาทหลัก) of a user.
 */
export function getPrimaryRole(
  user?: Pick<Teacher, 'role' | 'roles'> | null
): UserRole {
  const roles = getUserRoles(user);
  return roles[0] || 'teacher';
}

/**
 * Returns the Secondary Roles (บทบาทรอง) of a user (index 1..n).
 */
export function getSecondaryRoles(
  user?: Pick<Teacher, 'role' | 'roles'> | null
): UserRole[] {
  return getUserRoles(user).slice(1);
}

export function getRolePriority(
  user?: Pick<Teacher, 'role' | 'roles'> | null
): number {
  const primary = getPrimaryRole(user);
  return ROLE_DEF_MAP[primary]?.priority ?? 99;
}

/**
 * Checks if a user holds a specific role.
 */
export function hasRole(
  user: Pick<Teacher, 'role' | 'roles'> | null | undefined,
  role: UserRole
): boolean {
  if (!user) return false;
  return getUserRoles(user).includes(role);
}

/**
 * Checks if a user holds ANY of the provided roles.
 */
export function hasAnyRole(
  user: Pick<Teacher, 'role' | 'roles'> | null | undefined,
  allowedRoles: UserRole[]
): boolean {
  if (!user || allowedRoles.length === 0) return false;
  const userRoles = getUserRoles(user);
  return allowedRoles.some((r) => userRoles.includes(r));
}

/**
 * Helper for components receiving either a single legacy role string OR an array of roles.
 */
export function roleInputHasAny(
  roleOrRoles: UserRole | UserRole[] | string | string[] | null | undefined,
  allowedRoles: UserRole[]
): boolean {
  if (!roleOrRoles || allowedRoles.length === 0) return false;
  if (Array.isArray(roleOrRoles)) {
    return roleOrRoles.some((r) => isValidUserRole(r) && allowedRoles.includes(r));
  }
  return isValidUserRole(roleOrRoles) && allowedRoles.includes(roleOrRoles);
}

/**
 * True ONLY if the user's sole role is `special_teacher` (no additional student-management role).
 * Because Multi-Role permissions are additive, a user with ['teacher', 'special_teacher'] or
 * ['admin', 'special_teacher'] is NOT restricted from editing student records.
 */
export function isRestrictedSpecialTeacher(
  user?: Pick<Teacher, 'role' | 'roles'> | null
): boolean {
  if (!user) return false;
  const roles = getUserRoles(user);
  return (
    roles.includes('special_teacher') &&
    !roles.some((r) =>
      ['teacher', 'academic', 'deputy', 'admin', 'discipline', 'staff'].includes(r)
    )
  );
}

/**
 * True when the user only holds teaching roles (`teacher` / `special_teacher`) and
 * does NOT hold any administrative/academic/oversight role.
 */
export function isOnlyTeachingUser(
  user?: Pick<Teacher, 'role' | 'roles'> | null
): boolean {
  if (!user) return false;
  const roles = getUserRoles(user);
  return !roles.some((r) =>
    ['admin', 'deputy', 'academic', 'discipline', 'staff'].includes(r)
  );
}

export function getRoleDefinition(role?: string | null): RoleDefinition {
  if (isValidUserRole(role)) {
    return ROLE_DEF_MAP[role];
  }
  return ROLE_DEF_MAP.teacher;
}

export function getUserRoleLabels(
  user?: Pick<Teacher, 'role' | 'roles'> | null,
  useShort = true
): string {
  const roles = getUserRoles(user);
  if (roles.length === 0) return useShort ? 'ครูผู้สอน' : 'คุณครูผู้สอน';
  return roles
    .map((r) => (useShort ? ROLE_DEF_MAP[r].shortLabel : ROLE_DEF_MAP[r].label))
    .join(' / ');
}
