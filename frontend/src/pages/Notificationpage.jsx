import React, { useEffect, useState } from "react";
import { IoMdAdd } from "react-icons/io";
import { MdDelete } from "react-icons/md";
import { useDispatch, useSelector } from "react-redux";
import image from "../images/user.png";
import {
  createNotification,
  getAllNotifications,
  deleteNotification,
} from "../features/notificationSlice";
import { io } from "socket.io-client";
import toast from "react-hot-toast";
import FormattedTime from "../lib/FormattedTime";
import NoData from "../Components/NoData";
import { ListSkeleton } from "../Components/LoadingSkeletons";
import DrawerPanel from "../Components/DrawerPanel";
import { validateTextInput } from "../lib/formValidation";
import ConfirmModal from "../Components/ConfirmModal";
import { Button } from "../UI";

const FORM_LABEL = "mb-1.5 block text-[13px] font-medium text-souq-ink";
const FORM_FIELD =
  "min-h-[48px] w-full rounded-xl border border-souq-line bg-white px-3.5 text-sm text-souq-ink outline-none transition placeholder:text-souq-muted focus:border-souq-teal focus:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
const titleRule = (value) => validateTextInput(value, "Title", { required: true, minLength: 2, maxLength: 120 });
const typeRule = (value) => validateTextInput(value, "Type", { required: true, minLength: 2, maxLength: 240 });

function NotificationPage() {
  const dispatch = useDispatch();
  const { notifications, isLoading } = useSelector((state) => state.notification);
  const { user } = useSelector((state) => state.auth);
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [errors, setErrors] = useState({});
  const [isFormVisible, setIsFormVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [, setSocket] = useState(null);

  useEffect(() => {
    const newSocket = io(
      "https://advanced-inventory-management-system-v1.onrender.com",
      {
        withCredentials: true,
        transports: ["websocket", "polling"],
      },
    );
    setSocket(newSocket);

    dispatch(getAllNotifications());

    newSocket.on("newNotification", (newNotification) => {
      toast.custom(
        (t) => (
          <div
            className={`flex items-center p-4 rounded-lg shadow-lg bg-white text-gray-800 ${t.visible ? "animate-enter" : "animate-leave"}`}
          >
            <img
              src={user?.ProfilePic || image}
              alt="Notification"
              className="w-10 h-10 rounded-full mr-3"
            />
            <div>
              <p className="font-medium">{newNotification.name}</p>
              <p className="text-sm text-gray-600">{newNotification.type}</p>
            </div>
            <Button
              onClick={() => toast.dismiss(t.id)}
              className="ml-4 text-gray-500 hover:text-gray-700"
            >
              &times;
            </Button>
          </div>
        ),
        {
          duration: 4000,
          position: "top-right",
        },
      );
      dispatch(getAllNotifications());
    });

    return () => {
      newSocket.disconnect();
    };
  }, [dispatch, user?.ProfilePic]);

  const resetForm = () => {
    setName("");
    setType("");
    setErrors({});
  };

  const validateField = (field, value, validator) => {
    const result = validator(value);
    setErrors((prev) => ({
      ...prev,
      [field]: result.ok ? "" : result.message,
    }));
    return result;
  };

  const submitNotification = async (e) => {
    e.preventDefault();

    const titleCheck = validateField("name", name, (value) =>
      validateTextInput(value, "Title", {
        required: true,
        minLength: 2,
        maxLength: 120,
      }),
    );
    if (!titleCheck.ok) return toast.error(titleCheck.message);

    const typeCheck = validateField("type", type, (value) =>
      validateTextInput(value, "Type", {
        required: true,
        minLength: 2,
        maxLength: 240,
      }),
    );
    if (!typeCheck.ok) return toast.error(typeCheck.message);

    const notificationData = { name: titleCheck.value, type: typeCheck.value };
    dispatch(createNotification(notificationData))
      .unwrap()
      .then(() => {
        toast.success("Notification added successfully");
        resetForm();
        setIsFormVisible(false);
      })
      .catch(() => toast.error("Failed to add notification"));
  };

  const closeDrawer = () => {
    setIsFormVisible(false);
  };

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <section aria-label="Notifications" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All notifications</h2>
            <p className="mt-[3px] text-[12.5px] text-souq-muted">
              {notifications.length} {notifications.length === 1 ? "notification" : "notifications"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsFormVisible(true);
            }}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-souq-primary px-5 text-sm font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink"
          >
            <IoMdAdd className="text-xl" aria-hidden="true" /> Add notification
          </button>
        </div>

        {isLoading ? (
          <div className="border-t border-souq-divider"><ListSkeleton items={6} /></div>
        ) : notifications.length > 0 ? (
          notifications.map((notification) => (
            <div
              key={notification.id}
              className="flex items-center gap-4 border-t border-souq-divider px-[22px] py-3.5 hover:bg-souq-hover"
            >
              <img
                src={user?.ProfilePic || image}
                alt=""
                className="h-11 w-11 shrink-0 rounded-full border border-souq-line object-cover"
              />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[13.5px] font-semibold text-souq-ink">{notification.name}</h3>
                <p className="text-[13px] text-souq-ink-soft">{notification.type}</p>
                <p className="mt-0.5 text-xs text-souq-muted">
                  <FormattedTime timestamp={notification.createdAt} />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(notification)}
                title="Delete"
                aria-label={"Delete " + notification.name}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-souq-line bg-white text-[#C0243B] hover:bg-[#FDECEE]"
              >
                <MdDelete size={20} aria-hidden="true" />
              </button>
            </div>
          ))
        ) : (
          <div className="border-t border-souq-divider p-10">
            <NoData
              title="No Notifications Found"
              description="Try adding notification to get started."
            />
          </div>
        )}
      </section>

      <DrawerPanel
        open={isFormVisible}
        title="Add notification"
        onClose={closeDrawer}
        showMinimize={false}
        widthClass="w-full sm:w-[420px]"
        bodyClassName="flex flex-col"
      >
        <form onSubmit={submitNotification} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            <div>
              <label htmlFor="notif-title" className={FORM_LABEL}>Title <span className="text-[#EE4445]">*</span></label>
              <input
                id="notif-title"
                type="text"
                value={name}
                onChange={(e) => {
                  const value = e.target.value;
                  setName(value);
                  validateField("name", value, titleRule);
                }}
                onBlur={(e) => validateField("name", e.target.value, titleRule)}
                className={FORM_FIELD}
                placeholder="Enter title"
                required
                maxLength={120}
              />
              {errors.name && <p className="souq-field-error">{errors.name}</p>}
            </div>
            <div>
              <label htmlFor="notif-type" className={FORM_LABEL}>Type <span className="text-[#EE4445]">*</span></label>
              <textarea
                id="notif-type"
                value={type}
                onChange={(e) => {
                  const value = e.target.value;
                  setType(value);
                  validateField("type", value, typeRule);
                }}
                onBlur={(e) => validateField("type", e.target.value, typeRule)}
                className={FORM_FIELD + " !min-h-[96px] py-3"}
                placeholder="Enter type"
                required
                maxLength={240}
              />
              {errors.type && <p className="souq-field-error">{errors.type}</p>}
            </div>
          </div>
          <div className="flex gap-3 border-t border-souq-divider p-4">
            <button type="button" onClick={closeDrawer} className="min-h-[48px] flex-1 rounded-xl border border-souq-line bg-white px-[18px] text-sm font-semibold text-souq-ink hover:bg-souq-control">
              Cancel
            </button>
            <Button type="submit" variant="primary" size="lg" className="flex-1">
              Add notification
            </Button>
          </div>
        </form>
      </DrawerPanel>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete this notification?"
        description={"This removes \u201C" + (deleteTarget?.name || "this notification") + "\u201D for everyone. This can't be undone."}
        confirmText="Delete notification"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          dispatch(deleteNotification(target.id));
        }}
      />
    </div>
  );
}

export default NotificationPage;
