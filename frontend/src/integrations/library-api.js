import { authenticated } from "./jwt-auth";
const get = (path, params) =>
  authenticated((api, headers) => api.get("/library" + path, { headers, params }));
const change = (method, path, data) =>
  authenticated((api, headers) => api.request({ method, url: "/library" + path, headers, data }));
export function apiMessage(error) {
  const message = error?.response?.data?.message;
  return typeof message === "string"
    ? message
    : "The library service could not complete this request.";
}
export async function apiResult(work) {
  try {
    return { data: await work, error: null };
  } catch (error) {
    return { data: null, error: new Error(apiMessage(error)) };
  }
}
export const libraryApi = {
  bookCover: (id) =>
    authenticated((api, headers) =>
      api.get(`/library/books/${id}/cover`, { headers, responseType: "blob" }),
    ),
  uploadBookCover: (id, file) => {
    const data = new FormData();
    data.append("cover", file);
    return change("PUT", `/books/${id}/cover`, data);
  },
  removeBookCover: (id) => change("DELETE", `/books/${id}/cover`),
  profile: () => get("/profile"),
  updateProfile: (data) => change("PUT", "/profile", data),
  closeProfile: (password) => change("POST", "/profile/close", { password }),
  books: (q, page = 0, pageSize = 20) => get("/books", { q, page, pageSize }),
  saveBook: (data, id) =>
    id === undefined ? change("POST", "/books", data) : change("PUT", "/books/" + id, data),
  archiveBook: (id) => change("DELETE", "/books/" + id),
  academics: () => get("/academics"),
  saveCategory: (name, id) =>
    id === undefined
      ? change("POST", "/categories", { name })
      : change("PUT", "/categories/" + id, { name }),
  removeCategory: (id) => change("DELETE", "/categories/" + id),
  members: (q, status) => get("/members", { q, status: status || undefined }),
  invite: (data) => change("POST", "/members", data),
  memberStatus: (id, status) => change("PUT", "/members/" + id + "/status", { status }),
  archiveMember: (id) => change("DELETE", "/members/" + id),
  resetMember: (id) => change("POST", "/members/" + id + "/reset"),
  approvals: () => get("/approvals"),
  activeLoans: (q = "", overdue = false) => get("/loans", { q, overdue }),
  myLoans: () => get("/me/loans"),
  issue: (bookId, memberId, issueDate, requestId) =>
    change("POST", "/loans", { bookId, memberId, issueDate, requestId }),
  returnLoan: (id) => change("POST", "/loans/" + id + "/return", {}),
  renew: (id) => change("POST", "/loans/" + id + "/renew"),
  fines: () => get("/fines"),
  myFines: () => get("/me/fines"),
  collect: (id, mode) => change("POST", "/fines/" + id + "/collect", { mode }),
  dashboard: () => get("/dashboard"),
  announcements: () => get("/announcements"),
  postAnnouncement: (data) => change("POST", "/announcements", data),
  removeAnnouncement: (id) => change("DELETE", "/announcements/" + id),
  notifications: () => get("/notifications"),
  unread: () => get("/notifications/unread"),
  markRead: (ids) => change("POST", "/notifications/read", { ids }),
  settings: () => get("/settings"),
  updateSettings: (warningDaysBeforeDue) => change("PUT", "/settings", { warningDaysBeforeDue }),
  activity: () => get("/reports/audit"),
  backup: () => get("/reports/backup"),
};
