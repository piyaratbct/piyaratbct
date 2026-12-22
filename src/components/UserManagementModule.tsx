import React, { useState } from 'react';
import { ShieldCheck, User, Users, Check, Layers, Star } from 'lucide-react';
import { Teacher, LessonRecord, UserRole } from '../types';
import {
  ALL_USER_ROLES,
  getPrimaryRole,
  getRoleDefinition,
  getSecondaryRoles,
  getUserRoles,
  hasAnyRole,
  hasRole,
  normalizeRolesPayload,
} from '../lib/roleUtils';

interface UserManagementModuleProps {
  teachers: Teacher[];
  records: LessonRecord[];
  currentTeacher: Teacher;
  onDeleteTeacher: (teacherId: string) => Promise<void>;
  onUpdateTeacher?: (teacherId: string, updates: Partial<Teacher>) => Promise<void>;
}

export const UserManagementModule: React.FC<UserManagementModuleProps> = ({
  teachers,
  records,
  currentTeacher,
  onDeleteTeacher,
  onUpdateTeacher,
}) => {
  const [adminSearchQuery, setAdminSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'multi' | UserRole>('all');
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [editData, setEditData] = useState<Partial<Teacher>>({});
  const [editPrimaryRole, setEditPrimaryRole] = useState<UserRole>('teacher');
  const [editSecondaryRoles, setEditSecondaryRoles] = useState<UserRole[]>([]);

  const canAccess = hasAnyRole(currentTeacher, ['admin', 'staff']);
  const isAdmin = hasRole(currentTeacher, 'admin');

  if (!canAccess) {
    return (
      <div className="p-12 text-center text-rose-600 bg-rose-50 rounded-2xl border border-rose-200 animate-in fade-in">
        <ShieldCheck className="h-12 w-12 mx-auto mb-3 opacity-50" />
        <h3 className="text-lg font-black tracking-wide">Unauthorized Access</h3>
        <p className="text-sm font-semibold mt-1 text-rose-500">
          เฉพาะผู้ดูแลระบบ (Admin) และเจ้าหน้าที่ธุรการ (Staff) เท่านั้นที่สามารถเข้าถึงการจัดการผู้ใช้งานได้
        </p>
      </div>
    );
  }

  const handleChangePrimaryRole = (newPrimary: UserRole) => {
    setEditPrimaryRole(newPrimary);
    setEditSecondaryRoles((prev) => prev.filter((r) => r !== newPrimary));
  };

  const toggleSecondaryRole = (roleId: UserRole) => {
    if (roleId === editPrimaryRole) return;
    setEditSecondaryRoles((prev) =>
      prev.includes(roleId) ? prev.filter((r) => r !== roleId) : [...prev, roleId]
    );
  };

  const multiRoleCount = teachers.filter((t) => getUserRoles(t).length > 1).length;

  const filteredTeachers = teachers.filter((teacher) => {
    const teacherRoles = getUserRoles(teacher);
    if (roleFilter === 'multi' && teacherRoles.length <= 1) return false;
    if (roleFilter !== 'all' && roleFilter !== 'multi' && !teacherRoles.includes(roleFilter)) {
      return false;
    }

    if (!adminSearchQuery.trim()) return true;
    const query = adminSearchQuery.toLowerCase();
    const roleText = teacherRoles
      .map((r) => `${getRoleDefinition(r).label} ${getRoleDefinition(r).shortLabel}`)
      .join(' ')
      .toLowerCase();

    return (
      (teacher.displayName || '').toLowerCase().includes(query) ||
      (teacher.thaiName || '').toLowerCase().includes(query) ||
      (teacher.englishName || '').toLowerCase().includes(query) ||
      (teacher.email || '').toLowerCase().includes(query) ||
      (teacher.employeeId || '').toLowerCase().includes(query) ||
      (teacher.affiliation || '').toLowerCase().includes(query) ||
      roleText.includes(query)
    );
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header */}
      <div className="bg-gradient-to-r from-violet-100 via-white to-sky-50 text-slate-800 p-6 rounded-2xl shadow-xs border border-violet-200/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 print:hidden">
        <div className="space-y-1">
          <span className="text-[10px] font-black text-violet-700 uppercase tracking-wider flex items-center gap-1.5 bg-violet-50 px-2.5 py-1 rounded-sm border border-violet-200 w-fit">
            <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
            แผงควบคุมระบบ และจัดการสมาชิก (Multi-Role Access Control)
          </span>
          <h3 className="text-base font-black tracking-tight mt-1.5 text-slate-900">
            ระบบบริหารจัดการบัญชีผู้ใช้งาน และกำหนดหลายบทบาทต่อบัญชี
          </h3>
          <p className="text-xs text-slate-500 font-semibold mt-0.5">
            ผู้ดูแลระบบสามารถกำหนดบทบาทให้ 1 บัญชีถือได้มากกว่า 1 บทบาทพร้อมกัน (เช่น ครูผู้สอน + ฝ่ายปกครอง หรือ ฝ่ายวิชาการ + ธุรการ) โดยสิทธิ์การใช้งานจะถูกรวมเข้าด้วยกันโดยอัตโนมัติ
          </p>
        </div>
        <div className="px-3 py-1.5 bg-violet-600 rounded-xl text-[10px] font-extrabold text-white shadow-sm flex items-center gap-1.5 shrink-0">
          <Layers className="h-3.5 w-3.5" />
          <span>รองรับหลายบทบาท (Multi-Role)</span>
        </div>
      </div>

      {/* Metrics cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        <button
          type="button"
          onClick={() => setRoleFilter('all')}
          className={`text-left bg-white p-4 rounded-xl border shadow-xs transition-all ${
            roleFilter === 'all' ? 'border-violet-400 ring-2 ring-violet-100' : 'border-slate-100 hover:border-slate-200'
          }`}
        >
          <span className="text-[10px] text-slate-400 font-black uppercase tracking-wide block">สมาชิกทั้งหมด</span>
          <span className="text-xl font-extrabold text-slate-800 mt-1 block">{teachers.length} บัญชี</span>
        </button>
        <button
          type="button"
          onClick={() => setRoleFilter('multi')}
          className={`text-left bg-white p-4 rounded-xl border shadow-xs transition-all ${
            roleFilter === 'multi' ? 'border-fuchsia-400 ring-2 ring-fuchsia-100' : 'border-slate-100 hover:border-slate-200'
          }`}
        >
          <span className="text-[10px] text-fuchsia-600 font-black uppercase tracking-wide block">ถือหลายบทบาท</span>
          <span className="text-xl font-extrabold text-fuchsia-700 mt-1 block">{multiRoleCount} บัญชี</span>
        </button>
        <button
          type="button"
          onClick={() => setRoleFilter('teacher')}
          className={`text-left bg-white p-4 rounded-xl border shadow-xs transition-all ${
            roleFilter === 'teacher' ? 'border-sky-400 ring-2 ring-sky-100' : 'border-slate-100 hover:border-slate-200'
          }`}
        >
          <span className="text-[10px] text-slate-400 font-black uppercase tracking-wide block">ครูผู้สอน</span>
          <span className="text-xl font-extrabold text-sky-600 mt-1 block">
            {teachers.filter((t) => hasRole(t, 'teacher')).length} ท่าน
          </span>
        </button>
        <button
          type="button"
          onClick={() => setRoleFilter('special_teacher')}
          className={`text-left bg-white p-4 rounded-xl border shadow-xs transition-all ${
            roleFilter === 'special_teacher' ? 'border-teal-400 ring-2 ring-teal-100' : 'border-slate-100 hover:border-slate-200'
          }`}
        >
          <span className="text-[10px] text-slate-400 font-black uppercase tracking-wide block">ครูพิเศษ</span>
          <span className="text-xl font-extrabold text-teal-600 mt-1 block">
            {teachers.filter((t) => hasRole(t, 'special_teacher')).length} ท่าน
          </span>
        </button>
        <button
          type="button"
          onClick={() => setRoleFilter('academic')}
          className={`text-left bg-white p-4 rounded-xl border shadow-xs transition-all ${
            roleFilter === 'academic' ? 'border-emerald-400 ring-2 ring-emerald-100' : 'border-slate-100 hover:border-slate-200'
          }`}
        >
          <span className="text-[10px] text-slate-400 font-black uppercase tracking-wide block">วิชาการ / บริหาร</span>
          <span className="text-xl font-extrabold text-emerald-600 mt-1 block">
            {teachers.filter((t) => hasAnyRole(t, ['academic', 'deputy'])).length} ท่าน
          </span>
        </button>
        <button
          type="button"
          onClick={() => setRoleFilter('staff')}
          className={`text-left bg-white p-4 rounded-xl border shadow-xs transition-all ${
            roleFilter === 'staff' ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-100 hover:border-slate-200'
          }`}
        >
          <span className="text-[10px] text-slate-400 font-black uppercase tracking-wide block">ธุรการ / ปกครอง</span>
          <span className="text-xl font-extrabold text-indigo-600 mt-1 block">
            {teachers.filter((t) => hasAnyRole(t, ['staff', 'discipline'])).length} ท่าน
          </span>
        </button>
        <button
          type="button"
          onClick={() => setRoleFilter('admin')}
          className={`text-left bg-white p-4 rounded-xl border shadow-xs transition-all ${
            roleFilter === 'admin' ? 'border-violet-400 ring-2 ring-violet-100' : 'border-slate-100 hover:border-slate-200'
          }`}
        >
          <span className="text-[10px] text-slate-400 font-black uppercase tracking-wide block">ผู้ดูแลระบบ</span>
          <span className="text-xl font-extrabold text-violet-600 mt-1 block">
            {teachers.filter((t) => hasRole(t, 'admin')).length} บัญชี
          </span>
        </button>
      </div>

      {/* Filter control & Members Grid */}
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 pb-4 border-b border-slate-100">
          <div>
            <h4 className="font-extrabold text-sm text-slate-800 uppercase tracking-wide flex items-center gap-2">
              <User className="h-4.5 w-4.5 text-violet-600" />
              บัญชีครูและบุคลากร ({filteredTeachers.length})
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5 font-semibold">
              คลิก "แก้ไขข้อมูล" ในการ์ดของแต่ละท่านเพื่อติ๊กเลือกบทบาทเพิ่มเติมได้มากกว่า 1 บทบาท
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as any)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              <option value="all">ทุกบทบาท</option>
              <option value="multi">เฉพาะผู้ถือหลายบทบาท ({multiRoleCount})</option>
              {ALL_USER_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  บทบาท: {r.shortLabel}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="🔍 ค้นหา ชื่อ / อีเมล / บทบาท / กลุ่มสาระ..."
              value={adminSearchQuery}
              onChange={(e) => setAdminSearchQuery(e.target.value)}
              className="flex-1 md:w-64 px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500 bg-slate-50/50"
            />
          </div>
        </div>

        {/* Members Grid list */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTeachers.map((teacher) => {
            const teacherRecords = records.filter((r) => r.teacherId === teacher.id);
            const isSelf = teacher.id === currentTeacher.id;
            const teacherRoles = getUserRoles(teacher);

            return (
              <div
                key={teacher.id}
                className={`p-5 rounded-2xl border bg-white flex flex-col justify-between transition relative overflow-hidden ${
                  isSelf
                    ? 'border-violet-300 ring-2 ring-violet-200/40 bg-violet-50/10'
                    : 'border-slate-100 hover:border-slate-200 hover:shadow-xs'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex items-center space-x-3 min-w-0">
                      <div
                        className={`h-9 w-9 rounded-xl flex items-center justify-center text-sm font-black shrink-0 ${
                          isSelf ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {teacher.displayName ? teacher.displayName.charAt(0) : 'T'}
                      </div>
                      <div className="min-w-0">
                        <h5 className="font-extrabold text-xs text-slate-800 flex items-center gap-1.5 truncate">
                          <span className="truncate">{teacher.displayName || 'No Name'}</span>
                          {isSelf && (
                            <span className="px-1.5 py-0.5 bg-violet-600 text-white text-[8px] font-semibold rounded-sm tracking-wide shrink-0">
                              คุณ
                            </span>
                          )}
                        </h5>
                        <span className="block text-[9px] text-slate-400 font-mono mt-0.5">
                          {teacher.employeeId || 'No ID'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Primary & Secondary Role Badges */}
                  <div className="flex flex-wrap gap-1.5">
                    {teacherRoles.map((roleId, idx) => {
                      const cfg = getRoleDefinition(roleId);
                      const isPrimary = idx === 0;
                      return (
                        <span
                          key={roleId}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border inline-flex items-center gap-1 ${cfg.badgeStyle} ${
                            isPrimary ? 'shadow-2xs' : 'border-dashed opacity-90'
                          }`}
                          title={`${isPrimary ? 'บทบาทหลัก' : 'บทบาทรอง'}: ${cfg.description}`}
                        >
                          {isPrimary && <Star className="h-2.5 w-2.5 fill-current shrink-0" />}
                          <span>{cfg.shortLabel}</span>
                          {teacherRoles.length > 1 && (
                            <span className="text-[8.5px] opacity-75">
                              ({isPrimary ? 'หลัก' : 'รอง'})
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5 pt-1.5 border-t border-slate-50 text-[11px] text-slate-600 select-none">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 font-bold shrink-0">ชื่อภาษาไทย:</span>
                      <span className="font-semibold text-slate-800 truncate">{teacher.thaiName || '-'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 font-bold shrink-0">ชื่อภาษาอังกฤษ:</span>
                      <span className="font-semibold text-slate-800 truncate">{teacher.englishName || '-'}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 font-bold shrink-0">อีเมลติดต่อ:</span>
                      <span className="font-semibold text-slate-800 truncate max-w-[155px]" title={teacher.email}>
                        {teacher.email}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 font-bold shrink-0">สังกัดกลุ่มสาระ:</span>
                      <span
                        className="font-semibold text-slate-800 truncate max-w-[145px] text-right"
                        title={teacher.affiliation || 'ไม่ระบุ'}
                      >
                        {teacher.affiliation || 'ไม่ระบุ'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400 font-bold shrink-0">เบอร์โทรศัพท์:</span>
                      <span className="font-semibold text-slate-800">{teacher.phoneNumber || '-'}</span>
                    </div>
                  </div>

                  {/* Homeroom info & Edit Panel */}
                  <div className="pt-2 border-t border-slate-100">
                    {editingTeacherId === teacher.id ? (
                      <div className="space-y-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200/70">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="col-span-2">
                            <label className="text-[10px] font-bold text-slate-600">รหัสประจำตัว</label>
                            <input
                              type="text"
                              value={editData.employeeId || ''}
                              onChange={(e) => setEditData({ ...editData, employeeId: e.target.value })}
                              className="w-full mt-1 px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              placeholder="รหัสประจำตัว"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1">
                            <label className="text-[10px] font-bold text-slate-600">ชื่อภาษาไทย</label>
                            <input
                              type="text"
                              value={editData.thaiName || ''}
                              onChange={(e) => setEditData({ ...editData, thaiName: e.target.value })}
                              className="w-full mt-1 px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              placeholder="ชื่อภาษาไทย"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1">
                            <label className="text-[10px] font-bold text-slate-600">ชื่อภาษาอังกฤษ</label>
                            <input
                              type="text"
                              value={editData.englishName || ''}
                              onChange={(e) => setEditData({ ...editData, englishName: e.target.value })}
                              className="w-full mt-1 px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              placeholder="ชื่อภาษาอังกฤษ"
                            />
                          </div>

                          {/* Primary Role Selector */}
                          <div className="col-span-2">
                            <label className="text-[10px] font-bold text-slate-700 flex items-center gap-1 mb-1">
                              <Star className="h-3 w-3 text-amber-500 fill-amber-400" />
                              บทบาทหลัก (Primary Role) *
                            </label>
                            <select
                              value={editPrimaryRole}
                              onChange={(e) => handleChangePrimaryRole(e.target.value as UserRole)}
                              className="w-full px-2.5 py-1.5 text-xs font-bold rounded-lg border border-violet-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                            >
                              {ALL_USER_ROLES.map((roleOpt) => (
                                <option key={roleOpt.id} value={roleOpt.id}>
                                  {roleOpt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Secondary Roles Checkbox Selector */}
                          <div className="col-span-2">
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[10px] font-bold text-slate-700">
                                บทบาทรอง (Secondary Roles - เพิ่มเติมได้)
                              </label>
                              <span className="text-[10px] font-extrabold text-violet-700">
                                {editSecondaryRoles.length > 0
                                  ? `เลือกเพิ่ม ${editSecondaryRoles.length} บทบาท`
                                  : 'ไม่มีบทบาทรอง'}
                              </span>
                            </div>
                            <div className="space-y-1.5 bg-white p-2 rounded-lg border border-slate-200 max-h-44 overflow-y-auto">
                              {ALL_USER_ROLES.filter((roleOpt) => roleOpt.id !== editPrimaryRole).map(
                                (roleOpt) => {
                                  const checked = editSecondaryRoles.includes(roleOpt.id);
                                  return (
                                    <label
                                      key={roleOpt.id}
                                      className={`flex items-start gap-2 p-1.5 rounded-lg border cursor-pointer transition-colors ${
                                        checked
                                          ? 'bg-violet-50/70 border-violet-200'
                                          : 'bg-white border-transparent hover:bg-slate-50'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleSecondaryRole(roleOpt.id)}
                                        className="mt-0.5 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                                      />
                                      <div className="min-w-0 leading-tight">
                                        <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                                          <span>{roleOpt.label}</span>
                                          {checked && (
                                            <span className="text-[9px] px-1.5 py-0.2 bg-violet-100 text-violet-700 rounded font-bold">
                                              บทบาทรอง
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[9.5px] text-slate-500 mt-0.5">
                                          {roleOpt.description}
                                        </div>
                                      </div>
                                    </label>
                                  );
                                }
                              )}
                            </div>
                          </div>

                          <div className="col-span-2">
                            <label className="text-[10px] font-bold text-slate-600">กลุ่มสาระฯ</label>
                            <input
                              type="text"
                              value={editData.affiliation || ''}
                              onChange={(e) => setEditData({ ...editData, affiliation: e.target.value })}
                              className="w-full mt-1 px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              placeholder="กลุ่มสาระ"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1">
                            <label className="text-[10px] font-bold text-slate-600">ครูประจำชั้น</label>
                            <input
                              type="text"
                              value={editData.homeroomClass || ''}
                              onChange={(e) => setEditData({ ...editData, homeroomClass: e.target.value })}
                              className="w-full mt-1 px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              placeholder="เช่น ประถมศึกษาปีที่ 1/1"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1">
                            <label className="text-[10px] font-bold text-slate-600">ครูคู่ชั้น</label>
                            <input
                              type="text"
                              value={editData.coHomeroomClass || ''}
                              onChange={(e) => setEditData({ ...editData, coHomeroomClass: e.target.value })}
                              className="w-full mt-1 px-2 py-1 text-xs rounded border border-slate-200 bg-white"
                              placeholder="เช่น ประถมศึกษาปีที่ 1/1"
                            />
                          </div>
                        </div>
                        <div className="flex gap-2 justify-end mt-2">
                          <button
                            type="button"
                            onClick={() => setEditingTeacherId(null)}
                            className="px-2.5 py-1 text-[10px] bg-slate-200 text-slate-600 rounded-lg font-bold hover:bg-slate-300"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (onUpdateTeacher) {
                                const normalized = normalizeRolesPayload(
                                  [editPrimaryRole, ...editSecondaryRoles],
                                  editPrimaryRole
                                );
                                onUpdateTeacher(teacher.id, {
                                  ...editData,
                                  role: normalized.role,
                                  roles: normalized.roles,
                                });
                              }
                              setEditingTeacherId(null);
                            }}
                            className="px-3 py-1 text-[10px] bg-violet-600 hover:bg-violet-700 text-white rounded-lg font-bold flex items-center gap-1"
                          >
                            <Check className="h-3 w-3" /> บันทึก
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-between items-center bg-violet-50/50 p-2 rounded-xl mb-2 border border-violet-100/50">
                        <div className="text-[10px]">
                          {teacher.homeroomClass || teacher.coHomeroomClass ? (
                            <>
                              {teacher.homeroomClass && (
                                <div className="text-violet-700 font-bold">
                                  <Users className="h-3 w-3 inline mr-1" />
                                  ประจำชั้น: {teacher.homeroomClass}
                                </div>
                              )}
                              {teacher.coHomeroomClass && (
                                <div className="text-violet-600 font-semibold">
                                  <Users className="h-3 w-3 inline mr-1" />
                                  คู่ชั้น: {teacher.coHomeroomClass}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="text-slate-400 font-medium italic">ไม่มีข้อมูลประจำชั้น</div>
                          )}
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              const primary = getPrimaryRole(teacher);
                              const secondary = getSecondaryRoles(teacher);
                              setEditPrimaryRole(primary);
                              setEditSecondaryRoles(secondary);
                              setEditData({
                                thaiName: teacher.thaiName || '',
                                englishName: teacher.englishName || '',
                                employeeId: teacher.employeeId || '',
                                affiliation: teacher.affiliation || '',
                                role: primary,
                                roles: [primary, ...secondary],
                                homeroomClass: teacher.homeroomClass || '',
                                coHomeroomClass: teacher.coHomeroomClass || '',
                              });
                              setEditingTeacherId(teacher.id);
                            }}
                            className="text-[10px] bg-white border border-slate-200 px-2.5 py-1 rounded-lg text-slate-700 hover:bg-violet-50 hover:border-violet-200 hover:text-violet-700 shadow-xs font-bold shrink-0"
                          >
                            แก้ไขสิทธิ์/ข้อมูล
                          </button>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 mt-2 text-center">
                      <div className="p-2 bg-slate-50 rounded-xl leading-none">
                        <span className="text-[8px] text-slate-400 font-black block uppercase">สารบัญสะสม</span>
                        <span className="text-xs font-extrabold text-slate-800 mt-1 block">
                          {teacherRecords.length} แผน
                        </span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded-xl leading-none">
                        <span className="text-[8px] text-slate-400 font-black block uppercase">ลงนามแล้ว</span>
                        <span className="text-xs font-extrabold text-emerald-600 mt-1 block">
                          {teacherRecords.filter((r) => r.teacherSigned).length} แผน
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end">
                  {isSelf ? (
                    <span className="text-[10px] text-slate-400 italic font-semibold p-1.5 bg-slate-50 rounded-lg">
                      🔒 ป้องกันบัญชีตนเอง
                    </span>
                  ) : teacher.id === 't-default-1' ? (
                    <span className="text-[10px] text-slate-400 italic font-semibold p-1.5 bg-slate-50 rounded-lg">
                      🔒 ตัวอย่างระบบหลัก (ลบไม่ได้)
                    </span>
                  ) : isAdmin ? (
                    <button
                      type="button"
                      onClick={() => onDeleteTeacher(teacher.id)}
                      className="text-[10.5px] font-black text-rose-600 border border-rose-200 hover:bg-rose-50/80 hover:border-rose-300 px-3 py-1.5 rounded-lg active:scale-95 transition flex items-center gap-1.5"
                    >
                      🗑️ ลบบัญชีผู้ใช้ครู
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-400 italic font-semibold">โหมดดูข้อมูล</span>
                  )}
                </div>
              </div>
            );
          })}

          {filteredTeachers.length === 0 && (
            <div className="col-span-full py-16 text-center text-xs text-slate-400 font-bold">
              ไม่พบบัญชีผู้ใช้ครูที่ตรงกับเงื่อนไขการค้นหา
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
