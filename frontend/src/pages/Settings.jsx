import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import toast from "react-hot-toast";
import {
  Camera,
  Mail,
  RefreshCcw,
  Save,
  Upload,
  UserRound,
} from "lucide-react";
import { fetchCurrentUser, updateCompanyInfo, updateProfile } from "../features/authSlice";
import axiosInstance from "../lib/axios";

const emptyForm = {
  companyName: "",
  companyDescription: "",
  companyLogo: "",
  companyPhone: "",
  companyAddress: "",
  taxRate: "",
  openingBalance: "",
};

const companyFormFromUser = (user) => ({
  companyName: user?.companyName || "",
  companyDescription: user?.companyDescription || "",
  companyLogo: user?.companyLogo || "",
  companyPhone: user?.companyPhone || "",
  companyAddress: user?.companyAddress || "",
  taxRate: user?.taxRate ? String(user.taxRate) : "",
  openingBalance: user?.openingBalance ? String(user.openingBalance) : "",
});

const FIELD_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const GHOST_BTN =
  "inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control";
const PRIMARY_BTN =
  "inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 disabled:opacity-70";

function Settings() {
  const dispatch = useDispatch();
  const { user, isupdateCompanyInfo } = useSelector((state) => state.auth);
  const companyFileRef = useRef(null);
  const personalFileRef = useRef(null);
  const [form, setForm] = useState(emptyForm);
  const [companyPreview, setCompanyPreview] = useState("");
  const [personalPreview, setPersonalPreview] = useState("");
  const [companyFileName, setCompanyFileName] = useState("");
  const [personalFileName, setPersonalFileName] = useState("");
  const [savingOfflineSettings, setSavingOfflineSettings] = useState(false);

  const updateOfflineSettings = async (settings) => {
    setSavingOfflineSettings(true);
    try {
      await axiosInstance.put("/offline/settings", settings);
      await dispatch(fetchCurrentUser()).unwrap();
      toast.success(settings.offlineEnabled ? (settings.offlineStopNew ? "New offline entries stopped. Waiting entries can still sync." : "Offline work enabled for this business.") : "Offline settings updated.");
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not update offline settings.");
    } finally {
      setSavingOfflineSettings(false);
    }
  };

  useEffect(() => {
    setForm(companyFormFromUser(user));
    setCompanyPreview(user?.companyLogo || "");
    setPersonalPreview(user?.ProfilePic || "");
    setCompanyFileName("");
    setPersonalFileName("");
    // Re-sync only when a field the form shows changes, not on every user update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user?.companyName,
    user?.companyDescription,
    user?.companyLogo,
    user?.companyPhone,
    user?.companyAddress,
    user?.taxRate,
    user?.openingBalance,
    user?.ProfilePic,
  ]);

  const companyInitials =
    (form.companyName || user?.name || "C")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "C";

  const personalInitials =
    (user?.name || "U")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U";

  const readImageAsDataUrl = (file, onDone) => {
    if (!file.type?.startsWith("image/")) {
      toast.error("Please select an image file.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be smaller than 5MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => onDone(String(reader.result || ""));
    reader.onerror = () => toast.error("Failed to read the image file.");
    reader.readAsDataURL(file);
  };

  const openCompanyPicker = () => {
    companyFileRef.current?.click();
  };

  const openPersonalPicker = () => {
    personalFileRef.current?.click();
  };

  const handleCompanyLogoChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    readImageAsDataUrl(file, (dataUrl) => {
      setForm((prev) => ({ ...prev, companyLogo: dataUrl }));
      setCompanyPreview(dataUrl);
      setCompanyFileName(file.name);
    });
  };

  const handlePersonalPhotoChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    readImageAsDataUrl(file, async (dataUrl) => {
      setPersonalPreview(dataUrl);
      setPersonalFileName(file.name);

      try {
        const result = await dispatch(updateProfile(dataUrl)).unwrap();
        toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Profile photo updated.");
      } catch (error) {
        toast.error(error || "Failed to update profile photo.");
      }
    });
  };

  const resetCompany = () => {
    setForm(companyFormFromUser(user));
    setCompanyPreview(user?.companyLogo || "");
    setCompanyFileName("");

    if (companyFileRef.current) {
      companyFileRef.current.value = "";
    }
  };

  const resetPersonal = () => {
    setPersonalPreview(user?.ProfilePic || "");
    setPersonalFileName("");

    if (personalFileRef.current) {
      personalFileRef.current.value = "";
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const companyName = form.companyName.trim();
    if (!companyName) {
      toast.error("Company name is required.");
      return;
    }
    const tax = Number(form.taxRate || 0);
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) {
      toast.error("Tax rate must be between 0 and 100.");
      return;
    }
    if (!Number.isFinite(Number(form.openingBalance || 0))) {
      toast.error("Opening balance must be a number.");
      return;
    }

    try {
      const result = await dispatch(
        updateCompanyInfo({
          companyName,
          companyDescription: form.companyDescription.trim(),
          companyLogo: form.companyLogo || "",
          phone: form.companyPhone.trim(),
          address: form.companyAddress.trim(),
          taxRate: Number(form.taxRate || 0),
          openingBalance: Number(form.openingBalance || 0),
        }),
      ).unwrap();

      toast.success(result?.offlinePending ? "Saved on this device; waiting to sync" : "Company information saved.");
      setCompanyFileName("");
    } catch (error) {
      toast.error(error || "Failed to save company information.");
    }
  };

  const isAdmin = user?.role === "admin";
  const cardHead = (title, subtitle) => (
    <div className="-mx-[22px] -mt-0.5 mb-[18px] border-b border-souq-divider px-[22px] pb-3.5">
      <h2 className="text-base font-semibold leading-[22px] text-souq-ink">{title}</h2>
      {subtitle && <p className="mt-[3px] text-[12.5px] text-souq-muted">{subtitle}</p>}
    </div>
  );

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-[15px]">
        <section className="souq-card">
          {cardHead("Personal info", "Your name, email and profile photo")}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex items-center gap-4">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-3xl bg-souq-primary text-2xl font-bold text-souq-on-brand">
                {personalPreview ? <img src={personalPreview} alt="Profile" className="h-full w-full object-cover" /> : personalInitials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-souq-ink">Profile photo</div>
                <input ref={personalFileRef} id="personal-photo-upload" type="file" accept="image/*" className="hidden" onChange={handlePersonalPhotoChange} />
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  <button type="button" onClick={openPersonalPicker} className={PRIMARY_BTN}>
                    <Camera className="h-4 w-4" aria-hidden="true" /> Change photo
                  </button>
                  <button type="button" onClick={resetPersonal} className={GHOST_BTN}>
                    <RefreshCcw className="h-4 w-4" aria-hidden="true" /> Reset
                  </button>
                </div>
                <div className="mt-2 text-xs text-souq-muted">{personalFileName || "PNG, JPG, WEBP or SVG up to 5MB"}</div>
              </div>
            </div>
            <dl className="grid gap-3">
              <div className="rounded-2xl bg-souq-subtle px-4 py-3">
                <dt className="flex items-center gap-2 text-[12.5px] font-semibold text-souq-muted"><UserRound className="h-4 w-4" aria-hidden="true" /> Name</dt>
                <dd className="mt-1 text-sm font-medium text-souq-ink">{user?.name || "Guest user"}</dd>
              </div>
              <div className="rounded-2xl bg-souq-subtle px-4 py-3">
                <dt className="flex items-center gap-2 text-[12.5px] font-semibold text-souq-muted"><Mail className="h-4 w-4" aria-hidden="true" /> Email</dt>
                <dd className="mt-1 break-all text-sm font-medium text-souq-ink">{user?.email || "guest@example.com"}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="souq-card">
          {cardHead("Company info", "Shown on bills, invoices and purchase orders")}
          <form className="space-y-6" onSubmit={handleSubmit}>
            <div className="grid gap-6 md:grid-cols-[220px_1fr]">
              <div className="rounded-2xl border border-dashed border-souq-teal-border bg-souq-teal-wash p-4">
                <div className="flex h-36 items-center justify-center overflow-hidden rounded-2xl bg-white">
                  {companyPreview ? (
                    <img src={companyPreview} alt="Company logo preview" className="h-full w-full object-contain p-3" />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-souq-primary text-2xl font-bold text-souq-on-brand">{companyInitials}</div>
                  )}
                </div>
                <input ref={companyFileRef} id="company-logo-upload" type="file" accept="image/*" className="hidden" onChange={handleCompanyLogoChange} />
                <button type="button" onClick={openCompanyPicker} className={`${PRIMARY_BTN} mt-4 w-full`}>
                  <Upload className="h-4 w-4" aria-hidden="true" /> Upload logo
                </button>
                <div className="mt-2.5 flex items-center justify-between gap-3 text-xs text-souq-muted">
                  <span>{companyFileName || "PNG, JPG, WEBP or SVG up to 5MB"}</span>
                  {companyPreview ? (
                    <button
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, companyLogo: "" }));
                        setCompanyPreview("");
                        setCompanyFileName("");
                        if (companyFileRef.current) companyFileRef.current.value = "";
                      }}
                      className="font-semibold text-[#C0243B] hover:underline"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label htmlFor="co-name" className={FIELD_LABEL}>Company name <span className="text-[#EE4445]">*</span></label>
                  <input id="co-name" className={FIELD} placeholder="Enter your company name" value={form.companyName} onChange={(event) => setForm((prev) => ({ ...prev, companyName: event.target.value }))} />
                </div>
                <div>
                  <label htmlFor="co-phone" className={FIELD_LABEL}>Phone</label>
                  <input id="co-phone" className={FIELD} maxLength={50} placeholder="e.g. 0300 1234567" value={form.companyPhone} onChange={(event) => setForm((prev) => ({ ...prev, companyPhone: event.target.value }))} />
                </div>
                <div>
                  <label htmlFor="co-tax" className={FIELD_LABEL}>Tax rate (%)</label>
                  <input id="co-tax" type="number" min="0" max="100" step="0.01" className={FIELD} placeholder="0" value={form.taxRate} onChange={(event) => setForm((prev) => ({ ...prev, taxRate: event.target.value }))} />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="co-address" className={FIELD_LABEL}>Address</label>
                  <input id="co-address" className={FIELD} maxLength={1000} placeholder="Street, city" value={form.companyAddress} onChange={(event) => setForm((prev) => ({ ...prev, companyAddress: event.target.value }))} />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="co-desc" className={FIELD_LABEL}>Description</label>
                  <textarea id="co-desc" rows={3} className={`${FIELD} py-3`} placeholder="Write a short description of your business" value={form.companyDescription} onChange={(event) => setForm((prev) => ({ ...prev, companyDescription: event.target.value }))} />
                </div>
                {isAdmin && (
                  <div className="md:col-span-2">
                    <label htmlFor="co-opening" className={FIELD_LABEL}>Opening bank balance (Rs)</label>
                    <input id="co-opening" type="number" step="0.01" className={FIELD} placeholder="0" value={form.openingBalance} onChange={(event) => setForm((prev) => ({ ...prev, openingBalance: event.target.value }))} />
                    <p className="mt-1.5 text-xs text-souq-muted">Cash in the bank when you started. Used as the starting point on Payment history.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-souq-divider pt-5 sm:flex-row sm:items-center sm:justify-end">
              <button type="button" onClick={resetCompany} className={GHOST_BTN}>
                <RefreshCcw className="h-4 w-4" aria-hidden="true" /> Reset
              </button>
              <button type="submit" disabled={isupdateCompanyInfo} className={PRIMARY_BTN}>
                <Save className="h-4 w-4" aria-hidden="true" /> {isupdateCompanyInfo ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </section>

        {isAdmin && (
          <section className="souq-card">
            {cardHead("Offline work", `Save sales, new customers and customer payments on a device for up to ${user?.offlineMaxHours || 72} hours`)}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-2xl text-sm text-souq-ink-soft">
                Warehouse scanning and catalog changes remain online-only.
              </p>
              {!user?.offlineEnabled ? (
                <button type="button" className={PRIMARY_BTN} disabled={savingOfflineSettings} onClick={() => updateOfflineSettings({ offlineEnabled: true, offlineStopNew: false })}>
                  {savingOfflineSettings ? "Enabling…" : "Enable offline work"}
                </button>
              ) : (
                <label className="inline-flex min-h-[44px] items-center gap-3 text-sm font-medium text-souq-ink">
                  <input
                    type="checkbox"
                    checked={Boolean(user?.offlineStopNew)}
                    disabled={savingOfflineSettings}
                    onChange={(event) => updateOfflineSettings({ offlineEnabled: true, offlineStopNew: event.target.checked })}
                    className="h-4 w-4 accent-teal-600"
                  />
                  {savingOfflineSettings ? "Saving…" : user?.offlineStopNew ? "New entries stopped" : "Stop new offline entries"}
                </label>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default Settings;
