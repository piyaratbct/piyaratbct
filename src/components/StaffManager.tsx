import React, { useState, useEffect } from "react";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { collection, updateDoc, doc, onSnapshot } from "firebase/firestore";
import { Teacher, GRADE_LEVELS, UserRole } from "../types";
import { Users, Edit2, Save, X, Search, Shield, GraduationCap, Phone, Star } from "lucide-react";
import {
  ALL_USER_ROLES,
  getPrimaryRole,
  getRoleDefinition,
  getRolePriority,
  getSecondaryRoles,
  getUserRoles,
  hasAnyRole,
  hasRole,
  normalizeRolesPayload,
} from "../lib/roleUtils";

interface StaffManagerProps {
  currentTeacher: Teacher;
}

export function StaffManager({ currentTeacher }: StaffManagerProps) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const [editPrimaryRole, setEditPrimaryRole] = useState<UserRole>("teacher");
  const [editSecondaryRoles, setEditSecondaryRoles] = useState<UserRole[]>([]);
  const [editHomeroom, setEditHomeroom] = useState<string>("");
  const [editCoHomeroom, setEditCoHomeroom] = useState<string>("");

  const [isProcessing, setIsProcessing] = useState(false);
  const canView = hasAnyRole(currentTeacher, ["admin", "academic", "deputy"]);
  const canEdit = canView;
  const canEditRoles = hasRole(currentTeacher, "admin");

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, "teachers"),
      (snapshot) => {
        const fetched: Teacher[] = [];
        snapshot.forEach((docSnap) => {
          fetched.push(docSnap.data() as Teacher);
        });
        fetched.sort((a, b) => {
          const wA = getRolePriority(a);
          const wB = getRolePriority(b);
          if (wA !== wB) return wA - wB;
          return (a.thaiName || "").localeCompare(b.thaiName || "");
        });
        setTeachers(fetched);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, "teachers")
    );

    return () => unsub();
  }, []);

  const handleEditClick = (t: Teacher) => {
    if (!canEdit) return;
    setEditingId(t.id);
    setEditPrimaryRole(getPrimaryRole(t));
    setEditSecondaryRoles(getSecondaryRoles(t));
    setEditHomeroom(t.homeroomClass || "");
    setEditCoHomeroom(t.coHomeroomClass || "");
  };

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

  const handleSave = async (id: string) => {
    try {
      setIsProcessing(true);
      const payload: Record<string, any> = {
        homeroomClass: editHomeroom,
        coHomeroomClass: editCoHomeroom,
      };
      if (canEditRoles) {
        const normalized = normalizeRolesPayload(
          [editPrimaryRole, ...editSecondaryRoles],
          editPrimaryRole
        );
        payload.role = normalized.role;
        payload.roles = normalized.roles;
      }
      await updateDoc(doc(db, "teachers", id), payload);
      setEditingId(null);
      window.dispatchEvent(
        new CustomEvent("app-custom-toast", {
          detail: {
            title: "บันทึกสำเร็จ",
            message: "อัปเดตข้อมูลบทบาทและครูประจำชั้นเรียบร้อยแล้ว",
            type: "success",
          },
        })
      );
    } catch (err) {
      console.error("Error updating teacher:", err);
      window.dispatchEvent(
        new CustomEvent("app-custom-toast", {
          detail: {
            title: "ไม่สามารถบันทึกได้",
            message: "เกิดข้อผิดพลาดในการบันทึกข้อมูลบุคลากร",
            type: "error",
          },
        })
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredTeachers = teachers.filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const roleText = getUserRoles(t)
      .map((r) => `${getRoleDefinition(r).label} ${getRoleDefinition(r).shortLabel}`)
      .join(" ")
      .toLowerCase();
    return (
      t.thaiName?.toLowerCase().includes(q) ||
      t.englishName?.toLowerCase().includes(q) ||
      t.displayName?.toLowerCase().includes(q) ||
      t.employeeId?.toLowerCase().includes(q) ||
      roleText.includes(q)
    );
  });

  if (!canView) {
    return (
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8 text-center max-w-2xl mx-auto mt-12">
        <div className="h-16 w-16 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <Shield className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-800 mb-2">ไม่มีสิทธิ์เข้าถึง</h2>
        <p className="text-slate-500 mb-6">
          คุณไม่มีสิทธิ์ในการเข้าถึงระบบจัดการบุคลากร (เฉพาะผู้ดูแลระบบ, รองผู้อำนวยการ, และฝ่ายวิชาการเท่านั้น)
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="p-6 border-b border-slate-100 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-800">ระบบจัดการบุคลากร (Staff Management)</h2>
            <p className="text-sm text-slate-500 mt-1">
              กำหนดบทบาท/สิทธิ์การใช้งาน (รองรับหลายบทบาทต่อ 1 บัญชี) และมอบหมายหน้าที่ครูประจำชั้น
            </p>
          </div>
        </div>

        <div className="relative max-w-xs w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="ค้นหาชื่อ, รหัส, บทบาท..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      <div className="p-6">
        {loading ? (
          <div className="text-center py-12 text-slate-500">กำลังโหลดข้อมูลบุคลากร...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="pb-3 text-sm font-bold text-slate-500">บุคลากร</th>
                  <th className="pb-3 text-sm font-bold text-slate-500">บทบาท/สิทธิ์ (Multi-Role)</th>
                  <th className="pb-3 text-sm font-bold text-slate-500">ครูประจำชั้น</th>
                  <th className="pb-3 text-sm font-bold text-slate-500 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTeachers.map((teacher) => {
                  const isEditing = editingId === teacher.id;
                  const teacherRoles = getUserRoles(teacher);

                  return (
                    <tr key={teacher.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-4 align-top">
                        <div className="flex items-center gap-3">
                          <div>
                            <div className="font-bold text-slate-800">{teacher.thaiName}</div>
                            <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                              <span>{teacher.employeeId || "-"}</span>
                              {teacher.phoneNumber && (
                                <span className="flex items-center gap-1">
                                  <Phone className="h-3 w-3" /> {teacher.phoneNumber}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 align-top">
                        {isEditing && canEditRoles ? (
                          <div className="space-y-2.5 max-w-[330px]">
                            <div>
                              <div className="text-[10px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                                <Star className="h-3 w-3 text-amber-500 fill-amber-400" />
                                บทบาทหลัก (Primary Role)
                              </div>
                              <select
                                value={editPrimaryRole}
                                onChange={(e) => handleChangePrimaryRole(e.target.value as UserRole)}
                                className="w-full border border-indigo-200 rounded-md px-2.5 py-1.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              >
                                {ALL_USER_ROLES.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <div className="text-[10px] font-bold text-slate-600 mb-1">
                                บทบาทรอง (Secondary Roles - เพิ่มได้มากกว่า 1)
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {ALL_USER_ROLES.filter((r) => r.id !== editPrimaryRole).map((r) => {
                                  const checked = editSecondaryRoles.includes(r.id);
                                  return (
                                    <label
                                      key={r.id}
                                      className={`flex items-center gap-1.5 px-2 py-1 rounded-md border text-xs font-semibold cursor-pointer ${
                                        checked
                                          ? "bg-indigo-50 border-indigo-200 text-indigo-800"
                                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleSecondaryRole(r.id)}
                                        className="rounded border-slate-300 text-indigo-600"
                                      />
                                      <span className="truncate">{r.shortLabel}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 max-w-[300px]">
                            {teacherRoles.map((r, idx) => {
                              const def = getRoleDefinition(r);
                              const isPrimary = idx === 0;
                              return (
                                <span
                                  key={r}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold border ${def.badgeStyle} ${
                                    isPrimary ? "" : "border-dashed opacity-90"
                                  }`}
                                  title={isPrimary ? "บทบาทหลัก" : "บทบาทรอง"}
                                >
                                  {isPrimary ? (
                                    <Star className="h-3 w-3 fill-current shrink-0" />
                                  ) : (
                                    <Shield className="h-3 w-3 shrink-0 opacity-75" />
                                  )}
                                  <span>{def.shortLabel}</span>
                                  {teacherRoles.length > 1 && (
                                    <span className="text-[9.5px] opacity-75">
                                      ({isPrimary ? "หลัก" : "รอง"})
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                            {isEditing && !canEditRoles && (
                              <span className="block w-full text-[10px] text-slate-400 mt-1">
                                (เฉพาะ Admin เท่านั้นที่แก้ไขบทบาทได้)
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-4 align-top">
                        {isEditing ? (
                          <div className="space-y-2">
                            <div>
                              <select
                                value={editHomeroom}
                                onChange={(e) => setEditHomeroom(e.target.value)}
                                className="w-full max-w-[200px] border border-slate-200 rounded-md px-3 py-1.5 text-sm"
                              >
                                <option value="">ไม่มี</option>
                                {GRADE_LEVELS.map((g) => (
                                  <option key={`p1-${g}`} value={g}>
                                    {g}
                                  </option>
                                ))}
                              </select>
                              <div className="text-[10px] text-slate-400 mt-1">ประจำชั้นหลัก</div>
                            </div>
                            <div>
                              <select
                                value={editCoHomeroom}
                                onChange={(e) => setEditCoHomeroom(e.target.value)}
                                className="w-full max-w-[200px] border border-slate-200 rounded-md px-3 py-1.5 text-sm"
                              >
                                <option value="">ไม่มี</option>
                                {GRADE_LEVELS.map((g) => (
                                  <option key={`p2-${g}`} value={g}>
                                    {g}
                                  </option>
                                ))}
                              </select>
                              <div className="text-[10px] text-slate-400 mt-1">ประจำชั้นร่วม (ถ้ามี)</div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {teacher.homeroomClass ? (
                              <div className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded inline-flex">
                                <GraduationCap className="h-4 w-4" />
                                {teacher.homeroomClass}
                              </div>
                            ) : (
                              <div className="text-sm text-slate-400">-</div>
                            )}

                            {teacher.coHomeroomClass && (
                              <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 bg-sky-50 px-2 py-0.5 rounded inline-flex">
                                ผช. {teacher.coHomeroomClass}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-4 align-top text-right">
                        {isEditing ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleSave(teacher.id)}
                              disabled={isProcessing}
                              className="p-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md disabled:opacity-50 transition-colors"
                              title="บันทึก"
                            >
                              <Save className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              disabled={isProcessing}
                              className="p-1.5 bg-slate-200 hover:bg-slate-300 text-slate-600 rounded-md transition-colors"
                              title="ยกเลิก"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          canEdit && (
                            <button
                              type="button"
                              onClick={() => handleEditClick(teacher)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" /> แก้ไข
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
