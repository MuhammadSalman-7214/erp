# Offline Entry and Sync Feature

## Feature proposal

**Project:** Inventory Management System  
**Purpose:** Let staff capture selected business records when the application cannot reach its backend, then sync those records when service returns.  
**Status:** Proposed

## 1. Summary

The feature allows a user to submit supported entries while offline or while the API is unavailable. The browser stores each entry locally in IndexedDB and labels it **Pending sync**. When the backend becomes reachable, the app sends the entry to the Express API. The server validates and saves it in MySQL, and the app marks it **Synced**. If it cannot be applied, the app retains it and shows the user what needs attention.

The app must not claim a pending entry has been saved to the server. The interface should clearly distinguish **Saved on this device** from **Synced to server**.

## 2. Current project context

The project has a React frontend and an Express/Node backend that uses MySQL. The frontend sends API requests through Axios. The current code uses browser storage for some preferences and session-related state, but does not implement an offline write queue. Supported business forms currently depend on the API being reachable.

If both the frontend and backend run on the same laptop, loss of internet alone may not interrupt local API and MySQL connections. Offline capture is most useful when the backend is remote or when the API itself is unavailable.

## 3. Goals and boundaries

### Goals

- Capture selected entries when the API cannot be reached.
- Keep pending entries across page reloads and browser restarts.
- Clearly show pending, syncing, synced, and needs-attention states.
- Retry temporary failures without creating duplicates.
- Preserve normal server-side validation, permissions, and business rules.

### Initial boundaries

- Start with one low-risk form, such as an inventory adjustment or customer note, after confirming the business workflow.
- Do not queue every API action by default.
- Treat payments, subscription actions, and other financially sensitive operations as a separate design decision.
- Offline capture does not guarantee that the server will accept an entry later; the app must communicate that distinction.

## 4. User experience

1. The user fills out a supported form and presses Save.
2. If the API accepts the request, the app shows **Synced** or the normal success state.
3. If the API is unreachable, the app stores the entry in IndexedDB and shows **Saved on this device · Pending sync**.
4. A persistent indicator shows the number of entries waiting to sync.
5. When the app can reach the API again, it attempts to sync pending entries.
6. Successful entries move to **Synced**. Validation, permission, or conflict failures move to **Needs attention**, with a clear explanation and a way to edit or retry where appropriate.

### Status definitions

| Status | Meaning |
|---|---|
| Pending | Stored on the device and waiting to be sent |
| Syncing | Currently being submitted to the backend |
| Synced | Confirmed as saved by the backend |
| Needs attention | The backend rejected the entry or requires user action |

## 5. Proposed technical design

### Frontend: React

- Add a small IndexedDB-backed outbox for supported write operations. Use a focused library such as `idb` or Dexie rather than storing business records in `localStorage`.
- Update the selected form submission flow to attempt the API request and, when appropriate, save an offline copy if the request fails due to connectivity.
- Add a pending-sync indicator and a screen or panel where users can review queued entries and errors.
- Start sync attempts on app launch, when connectivity appears to return, and after a retryable sync failure.
- Do not depend only on `navigator.onLine`; it indicates network status but does not prove that this API is reachable.

### Backend: Express and MySQL

- Continue to validate queued records through the same business rules as regular online submissions.
- Accept a unique client-generated idempotency key with each queued write.
- Store or otherwise recognize processed keys so repeated retries return the prior result instead of creating duplicate records.
- Return a clear result for success, validation failure, permission failure, or conflict.

### Sync flow

```text
React form
   |
   +-- API reachable and accepts request --> MySQL --> mark Synced
   |
   +-- API unavailable --> IndexedDB outbox --> mark Pending
                                             |
                                  API reachable again
                                             |
                                 submit with idempotency key
                                   /                   \
                              accepted              rejected/conflict
                                 |                       |
                            mark Synced           Needs attention
```

## 6. Suggested outbox record

Each queued item should have fields similar to:

```json
{
  "id": "client-generated-unique-id",
  "entityType": "inventoryAdjustment",
  "payload": {},
  "createdAt": "ISO-8601 timestamp",
  "status": "pending",
  "attemptCount": 0,
  "lastError": null,
  "accountId": "current-account",
  "userId": "current-user"
}
```

The exact payload depends on the chosen first form. Do not store passwords, session tokens, or payment card details in queued records. Protect access to local records and define cleanup behavior for logout, account switching, and shared devices.

## 7. Sync and error handling rules

- Send one queued item at a time initially; this makes ordering and errors easier to understand.
- Keep the original item until the server confirms success.
- Retry transient network and server errors with a delay, avoiding rapid repeated requests.
- Do not retry permanent validation or permission failures indefinitely; show them as **Needs attention**.
- Use the idempotency key so a lost response followed by a retry cannot duplicate a write.
- Define conflict behavior per record type. For example, if stock changed on the server while the device was offline, the app may need to refresh and ask the user to review the adjustment.
- Ensure tenant/account ownership is checked on the server; a client-supplied account ID is not trusted by itself.

## 8. Implementation phases

### Phase 1 — Scope and rules

- Select the first supported form.
- Identify required fields, permissions, ordering requirements, and conflict cases.
- Agree on which operations are excluded from offline mode.

### Phase 2 — Local outbox and interface

- Add IndexedDB storage and queue lifecycle helpers.
- Add the pending count and per-entry status UI.
- Update the selected form to save locally when the API is unavailable.

### Phase 3 — Reliable backend sync

- Add idempotency-key handling to the selected Express endpoint and MySQL persistence.
- Add the sync manager, retry behavior, and structured error responses.
- Keep existing online submissions working through the same backend rules.

### Phase 4 — Validation and pilot

- Walk through offline save, refresh/reopen, reconnect, successful sync, duplicate retry, validation failure, conflict, logout, and account switching scenarios.
- Pilot with the selected form and a small user group.
- Review unresolved entries and operational feedback before adding more forms.

### Phase 5 — Expand carefully

- Add other low-risk forms one by one.
- Design separate safeguards for sales, invoices, and payment-related workflows before supporting them offline.

## 9. Acceptance criteria

The first release is ready when:

- A supported form can be saved while the API is unavailable.
- The entry remains after a page reload or browser restart.
- The interface clearly labels it as pending and not yet on the server.
- Restoring API access eventually syncs the entry and updates its status.
- Retrying the same item does not create a duplicate server record.
- Rejected entries remain visible with an understandable reason and are not silently discarded.
- Normal online saves continue to work.
- Queued data is isolated to the correct user/account and handled safely at logout or account switch.

## 10. Meeting demo plan

1. Open the selected supported form while connected.
2. Disable the network or make the API unavailable.
3. Enter and save a record; show **Pending sync** and the pending count.
4. Refresh the page; show that the pending record remains.
5. Restore API access and trigger sync.
6. Show the record marked **Synced** and present on the server-backed screen.
7. Optionally demonstrate a rejected entry remaining visible as **Needs attention**.

For a reliable demonstration, use browser developer tools to take the API offline or use a remote backend and disconnect the device. If the frontend, backend, and MySQL are all local, disabling internet may leave local requests working.

## 11. Risks and decisions for the team

- **Conflicts:** What should happen if stock or another record changes on the server before a queued entry arrives?
- **Sensitive actions:** Which forms must remain online-only?
- **Shared devices:** Should pending records be cleared, retained, or require confirmation on logout?
- **Storage limits:** How should the app notify users if local storage is unavailable or full?
- **Data loss:** Browser storage can be cleared by a user or device policy; the app should communicate that pending records exist and should be synced as soon as possible.
- **Security:** Local browser storage is not a substitute for server-side authentication and authorization.

## 12. Short presentation summary

> We will add an IndexedDB outbox for selected forms. If the API is unavailable, the app will save the entry on the device and mark it Pending. When the API returns, a sync manager will submit it with a unique idempotency key, so retries do not create duplicates. The backend will still validate permissions and business rules, and any rejected or conflicting entry will remain visible for staff to resolve.
