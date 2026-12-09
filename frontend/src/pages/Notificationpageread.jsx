import React, { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { getAllNotifications } from "../features/notificationSlice";
import { io } from "socket.io-client";
import FormattedTime from "../lib/FormattedTime";
import image from "../images/user.png";
import NoData from "../Components/NoData";
function NotificationPageRead() {
  const dispatch = useDispatch();
  const { notifications } = useSelector((state) => state.notification);
  const { user } = useSelector((state) => state.auth);

  useEffect(() => {
    const socket = io(
      "https://advanced-inventory-management-system-v1.onrender.com",
      {
        withCredentials: true,
        transports: ["websocket", "polling"],
      },
    );

    dispatch(getAllNotifications());

    socket.on("newNotification", () => {
      dispatch(getAllNotifications());
    });

    return () => {
      socket.disconnect();
    };
  }, [dispatch]);

  return (
    <div className="min-h-[92vh] bg-souq-page p-4 sm:p-5">
      <section aria-label="Notifications" className="souq-card !px-0 !pb-0">
        <div className="mb-3.5 px-[22px]">
          <h2 className="text-base font-semibold leading-[22px] text-souq-ink">All notifications</h2>
          <p className="mt-[3px] text-[12.5px] text-souq-muted">
            {notifications.length} {notifications.length === 1 ? "notification" : "notifications"}
          </p>
        </div>
        {notifications.length > 0 ? (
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
            </div>
          ))
        ) : (
          <div className="border-t border-souq-divider p-10">
            <NoData title="No Notifications Found" />
          </div>
        )}
      </section>
    </div>
  );
}

export default NotificationPageRead;
