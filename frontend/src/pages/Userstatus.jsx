import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Plus, Search, ShieldCheck, SlidersHorizontal, Trash2, UserCog, Users } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import image from "../images/user.png";
import {
  staffUser,
  managerUser,
  adminUser,
  removeusers,
  createTeamMember,
  setJobFunctions,
  setReportsTo,
} from "../features/authSlice";
import toast from "react-hot-toast";
import { Button } from "../UI";
import RowActionsMenu from "../Components/RowActionsMenu";
import ConfirmModal from "../Components/ConfirmModal";
import NoData from "../Components/NoData";
import { usePageHeader } from "../lib/pageHeader";

const emptyTeamMemberForm = { name: "", email: "", password: "", role: "staff" };

const JOB_FUNCTIONS = [
  { value: "inbound", label: "Inbound (Receiving)" },
  { value: "outbound", label: "Outbound (Fulfillment)" },
  { value: "quality", label: "Quality Inspector" },
  { value: "inventory_control", label: "Inventory Control" },
  { value: "finance", label: "Finance" },
  { value: "procurement", label: "Procurement" },
  { value: "sales", label: "Sales" },
  { value: "audit", label: "Audit" },
];

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const TEAM_GRID = "grid grid-cols-[minmax(200px,1.6fr)_100px_minmax(150px,1fr)_minmax(110px,0.8fr)_44px] gap-3 px-[22px]";
const ROLE_PILLS = { admin: "souq-pill-purple", manager: "souq-pill-blue", staff: "souq-pill-green" };
const TEAM_KPI_STYLES = {
  teal: { hex: "#02C7B0", border: "#A9EBE3", wash: "#EAFAF8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(2,199,176,.30),rgba(255,255,255,0) 62%),#FFFFFF" },
  blue: { hex: "#1998FD", border: "#B4DBFE", wash: "#EAF4FF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(25,152,253,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  violet: { hex: "#7A5AF9", border: "#D0C5FD", wash: "#F2EEFF", glow: "radial-gradient(130% 85% at 0% 100%,rgba(122,90,249,.28),rgba(255,255,255,0) 62%),#FFFFFF" },
  orange: { hex: "#FE5B1E", border: "#FFC7AE", wash: "#FFF0E8", glow: "radial-gradient(130% 85% at 0% 100%,rgba(254,91,30,.26),rgba(255,255,255,0) 62%),#FFFFFF" },
};

// One row per person. Job-function tags and the reporting manager only matter
// for roles whose access can be narrowed, so admins get no access panel.
const TeamMemberRow = ({ member, role, possibleManagers, onRemove }) => {
  const dispatch = useDispatch();
  const [isSavingTags, setIsSavingTags] = useState(false);
  const [isSavingManager, setIsSavingManager] = useState(false);
  const [open, setOpen] = useState(false);

  const isAdmin = role === "admin";
  const currentTags = member.jobFunctions || [];

  const handleToggleTag = async (tag) => {
    const nextTags = currentTags.includes(tag)
      ? currentTags.filter((t) => t !== tag)
      : [...currentTags, tag];

    setIsSavingTags(true);
    const result = await dispatch(setJobFunctions({ userId: member.id, jobFunctions: nextTags }));
    setIsSavingTags(false);

    if (!setJobFunctions.fulfilled.match(result)) {
      toast.error(result.payload || "Could not update job functions");
    }
  };

  const handleManagerChange = async (event) => {
    const managerId = event.target.value ? Number(event.target.value) : null;
    setIsSavingManager(true);
    const result = await dispatch(setReportsTo({ userId: member.id, managerId }));
    setIsSavingManager(false);

    if (!setReportsTo.fulfilled.match(result)) {
      toast.error(result.payload || "Could not update reporting manager");
    }
  };

  const items = [
    !isAdmin && { label: open ? "Hide access" : "Manage access", icon: SlidersHorizontal, onClick: () => setOpen((v) => !v) },
    { label: "Remove user", icon: Trash2, danger: true, onClick: () => onRemove(member) },
  ].filter(Boolean);

  return (
    <div className="border-t border-souq-divider text-[13.5px] text-souq-ink">
      <div className={`${TEAM_GRID} items-center py-3 hover:bg-souq-hover`}>
        <span className="flex min-w-0 items-center gap-3">
          <img src={member?.ProfilePic || image} alt="" className="h-10 w-10 shrink-0 rounded-full bg-souq-control object-cover" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{member.name}</span>
            <span className="block truncate text-[12.5px] text-souq-muted">{member.email}</span>
          </span>
        </span>
        <span>
          <span className={`souq-pill ${ROLE_PILLS[role]}`}>{role.charAt(0).toUpperCase() + role.slice(1)}</span>
        </span>
        <span className="min-w-0 text-souq-ink-soft">
          {isAdmin ? (
            "—"
          ) : (
            <select
              aria-label={`Reports to for ${member.name}`}
              className="min-h-[40px] w-full rounded-lg border border-souq-line bg-white px-2.5 text-[13px] disabled:opacity-60"
              value={member.reports_to_user_id || ""}
              disabled={isSavingManager}
              onChange={handleManagerChange}
            >
              <option value="">No manager</option>
              {possibleManagers
                .filter((m) => m.id !== member.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
            </select>
          )}
        </span>
        <span>
          {isAdmin ? (
            <span className="text-souq-muted">Full access</span>
          ) : (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="inline-flex items-center gap-1 rounded-lg px-1 py-1 text-souq-ink-soft hover:text-souq-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-souq-blue-ink"
            >
              {currentTags.length ? `${currentTags.length} job function${currentTags.length > 1 ? "s" : ""}` : "Default access"}
              {open ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>
          )}
        </span>
        <RowActionsMenu label={`Actions for ${member.name}`} items={items} />
      </div>

      {open && !isAdmin && (
        <div className="border-t border-souq-divider bg-souq-subtle px-[22px] py-3.5">
          <p className="mb-2 text-[12.5px] font-medium text-souq-ink">Job functions</p>
          <div className="flex flex-wrap gap-2">
            {JOB_FUNCTIONS.map((fn) => {
              const active = currentTags.includes(fn.value);
              return (
                <button
                  key={fn.value}
                  type="button"
                  aria-pressed={active}
                  disabled={isSavingTags}
                  onClick={() => handleToggleTag(fn.value)}
                  className={`min-h-[36px] rounded-full border px-3.5 text-[12.5px] font-medium transition disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-souq-blue-ink ${
                    active
                      ? "border-souq-teal bg-souq-teal-tint text-souq-teal-ink"
                      : "border-souq-line bg-white text-souq-ink-soft hover:border-souq-teal"
                  }`}
                >
                  {fn.label}
                </button>
              );
            })}
          </div>
          {!currentTags.length && (
            <p className="mt-2 text-[12.5px] text-souq-muted">
              No job function tags — has full default {role} access.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

function Userstatus() {
  const { staffuser, manageruser, adminuser, user } = useSelector(
    (state) => state.auth,
  );
  const dispatch = useDispatch();
  const [form, setForm] = useState(emptyTeamMemberForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    dispatch(staffUser());
    dispatch(managerUser());
    dispatch(adminUser());
  }, [dispatch]);

  const handleremove = async (UserId) => {
    dispatch(removeusers(UserId))
      .then(() => {
        toast.success("user remove successffully");
      })
      .catch(() => {
        toast.error("error in remove user");
      });
  };

  const handleAddTeamMember = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.email.trim() || form.password.length < 6) {
      toast.error("Name, email, and a password of at least 6 characters are required");
      return;
    }

    setIsSubmitting(true);
    const result = await dispatch(createTeamMember(form));
    setIsSubmitting(false);

    if (createTeamMember.fulfilled.match(result)) {
      toast.success(`${form.role === "manager" ? "Manager" : "Staff"} added successfully`);
      setForm(emptyTeamMemberForm);
      setIsFormVisible(false);
      dispatch(staffUser());
      dispatch(managerUser());
    } else {
      toast.error(result.payload || "Failed to add team member");
    }
  };

  const admins = useMemo(() => (Array.isArray(adminuser) ? adminuser : []), [adminuser]);
  const managers = useMemo(() => (Array.isArray(manageruser) ? manageruser : []), [manageruser]);
  const staff = useMemo(() => (Array.isArray(staffuser) ? staffuser : []), [staffuser]);
  const possibleManagers = useMemo(() => [...admins, ...managers], [admins, managers]);

  const people = useMemo(() => {
    const all = [
      ...admins.map((m) => ({ member: m, role: "admin" })),
      ...managers.map((m) => ({ member: m, role: "manager" })),
      ...staff.map((m) => ({ member: m, role: "staff" })),
    ];
    const q = query.trim().toLowerCase();
    return all.filter(
      ({ member, role }) =>
        (roleFilter === "all" || role === roleFilter) &&
        (!q || `${member.name || ""} ${member.email || ""}`.toLowerCase().includes(q)),
    );
  }, [admins, managers, staff, query, roleFilter]);

  const kpis = [
    { label: "Team members", value: admins.length + managers.length + staff.length, accent: "teal", Icon: Users },
    { label: "Admins", value: admins.length, accent: "violet", Icon: ShieldCheck },
    { label: "Managers", value: managers.length, accent: "blue", Icon: UserCog },
    { label: "Staff", value: staff.length, accent: "orange", Icon: Users },
  ];

  // The top bar shows the back button, title and subtitle while the form is open.
  usePageHeader(
    isFormVisible
      ? { title: "Add team member", subtitle: "Create a login for a manager or staff member", onBack: () => closeForm() }
      : null,
  );

  const closeForm = () => {
    setIsFormVisible(false);
    setForm(emptyTeamMemberForm);
  };

  if (isFormVisible) {
    return (
      <div className="min-h-full bg-souq-page p-4 sm:p-5">
        <form onSubmit={handleAddTeamMember} className="mx-auto flex max-w-[980px] flex-col gap-[15px]">
          <section className="souq-card">
            <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
              <h2 className="text-base font-semibold leading-[22px]">Account details</h2>
              <p className="mt-[3px] text-[12.5px] text-souq-muted">Name, email, password and role</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="tm-name" className={FORM_LABEL}>Name <span className="text-[#EE4445]">*</span></label>
                <input id="tm-name" type="text" required className={FORM_FIELD} placeholder="Full name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label htmlFor="tm-email" className={FORM_LABEL}>Email <span className="text-[#EE4445]">*</span></label>
                <input id="tm-email" type="email" required className={FORM_FIELD} placeholder="name@company.com" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              </div>
              <div>
                <label htmlFor="tm-password" className={FORM_LABEL}>Password <span className="text-[#EE4445]">*</span></label>
                <input id="tm-password" type="password" required minLength={6} autoComplete="new-password" className={FORM_FIELD} placeholder="At least 6 characters" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
              </div>
              <div>
                <label htmlFor="tm-role" className={FORM_LABEL}>Role</label>
                <select id="tm-role" className={FORM_FIELD} value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>
                  <option value="staff">Staff</option>
                  {user?.role !== "manager" && <option value="manager">Manager</option>}
                </select>
              </div>
            </div>
          </section>

          <div className="souq-card flex flex-wrap items-center justify-end gap-3 !px-[22px] !py-3.5">
            <button type="button" onClick={closeForm} className="min-h-[48px] rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">Cancel</button>
            <Button type="submit" loading={isSubmitting} loadingText="Adding..." variant="primary" size="lg">
              Add team member
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col gap-[15px] bg-souq-page p-4 sm:p-5">
      <section aria-label="Team totals" className="grid grid-cols-1 gap-gutter sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, accent, Icon }) => {
          const style = TEAM_KPI_STYLES[accent];
          return (
            <div key={label} className="flex flex-col gap-3 rounded-card border p-4" style={{ borderColor: style.border, background: style.glow }}>
              <div className="flex items-center gap-2.5 text-sm font-medium text-souq-ink">
                <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl" style={{ background: style.wash }}>
                  <Icon size={20} strokeWidth={2.1} color={style.hex} aria-hidden="true" />
                </span>
                {label}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="text-[25px] font-semibold leading-none tracking-[-0.02em] text-souq-ink">{Number(value || 0).toLocaleString()}</div>
                <span className="flex h-11 items-end gap-1.5" aria-hidden="true">
                  {[14, 22, 32].map((h) => (
                    <i key={h} className="block w-3.5 rounded-[5px]" style={{ height: h, background: style.hex + "40" }} />
                  ))}
                  <i className="block h-11 w-3.5 rounded-[5px]" style={{ background: "linear-gradient(180deg, " + style.hex + "99, " + style.hex + ")" }} />
                </span>
              </div>
            </div>
          );
        })}
      </section>

      <section aria-label="Filters" className="souq-card flex flex-wrap items-center gap-2.5 !px-3.5 !py-2.5">
        <label className="flex min-h-[48px] min-w-[220px] flex-[2_1_320px] items-center gap-2.5 rounded-xl bg-souq-control px-3.5 focus-within:shadow-[0_0_0_2px_#7A5AF9]">
          <Search size={18} className="shrink-0 text-souq-muted" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={120} aria-label="Search team" placeholder="Search by name or email" className="min-w-0 flex-1 border-0 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted focus:ring-0" />
        </label>
        <select aria-label="Role filter" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="min-h-[48px] min-w-[150px] rounded-xl border border-souq-line bg-white px-3.5 text-sm font-medium text-souq-ink">
          <option value="all">All roles</option>
          <option value="admin">Admins</option>
          <option value="manager">Managers</option>
          <option value="staff">Staff</option>
        </select>
      </section>

      <section aria-label="Team" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">Team</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">{people.length} shown · tag job functions to narrow what someone can do</p>
          </div>
          <button type="button" onClick={() => setIsFormVisible(true)} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink">
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Add team member
          </button>
        </div>

        {people.length === 0 ? (
          <div className="border-t border-souq-divider p-10 text-center">
            <NoData title="No Users Found" description="Try adjusting filters or add a team member." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[860px]">
              <div className={`${TEAM_GRID} bg-souq-subtle py-[9px] text-[11.5px] font-semibold uppercase leading-4 tracking-[0.06em] text-souq-muted`}>
                <span className="text-souq-ink">Member</span>
                <span>Role</span>
                <span>Reports to</span>
                <span>Access</span>
                <span className="sr-only">Actions</span>
              </div>
              {people.map(({ member, role }) => (
                <TeamMemberRow
                  key={`${role}-${member.id}`}
                  member={member}
                  role={role}
                  possibleManagers={possibleManagers}
                  onRemove={setDeleteTarget}
                />
              ))}
            </div>
          </div>
        )}
        <div className="border-t border-souq-divider px-[22px] py-2.5 text-[12.5px] text-souq-muted">
          {people.length} of {admins.length + managers.length + staff.length} team members
        </div>
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove this user?"
        description={`This permanently removes “${deleteTarget?.name}” and their login. This can't be undone.`}
        confirmText="Remove user"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          handleremove(target.id);
        }}
      />
    </div>
  );
}

export default Userstatus;
