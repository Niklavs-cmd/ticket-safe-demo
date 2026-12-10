export class RequestError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "RequestError";
    Object.assign(this, details);
  }
}

const STORAGE_KEY = "ticketsafe-pending-request";
const isStoredRequest = (value) =>
  value &&
  typeof value.requestId === "string" &&
  typeof value.action === "string" &&
  typeof value.role === "string";

export function createApiClient({
  fetchImpl = fetch,
  storage,
  timeoutMs = 15000,
  storageKey = STORAGE_KEY,
  idFactory = () => crypto.randomUUID(),
  getDeploymentId = () => undefined,
  onState = () => {},
  onPending = () => {},
} = {}) {
  let running = false,
    pending = null;
  try {
    const stored = JSON.parse(storage?.getItem(storageKey) || "null");
    if (isStoredRequest(stored)) pending = stored;
  } catch {}

  async function request(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        ...options,
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok)
        throw new RequestError(
          data.error || "The request could not be completed.",
          {
            status: response.status,
            uncertain: response.status >= 500,
          },
        );
      return data;
    } finally {
      clearTimeout(timer);
    }
  }
  async function refresh() {
    const state = await request("/api/state");
    onState(state);
    return state;
  }
  function remember(payload) {
    try {
      if (!storage) throw Error("Storage unavailable");
      storage.setItem(storageKey, JSON.stringify(payload));
      pending = payload;
    } catch {
      throw new RequestError(
        "Enable browser storage before making a purchase or changing a ticket.",
        { code: "STORAGE" },
      );
    }
  }
  function forget() {
    pending = null;
    try {
      storage?.removeItem(storageKey);
    } catch {}
  }
  async function execute(payload, readOnly = false) {
    if (running)
      throw new RequestError("Please wait for the current request to finish.", {
        code: "BUSY",
      });
    running = true;
    onPending(true);
    try {
      const data = await request("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Ticket-Demo": "1" },
        body: JSON.stringify(payload),
      });
      if (data.state) onState(data.state);
      if (!readOnly) forget();
      return data;
    } catch (failure) {
      const uncertain =
        !readOnly && (!(failure instanceof RequestError) || failure.uncertain);
      if (!readOnly && !uncertain && failure.status !== 401) forget();
      try {
        await refresh();
      } catch {}
      throw new RequestError(
        uncertain
          ? "The result has not been confirmed. Check this request again to recover its result without submitting a second payment."
          : failure instanceof RequestError
            ? failure.message
            : "Connection lost. Check that the local app is running and try again.",
        {
          status: failure.status,
          uncertain,
          action: payload.action,
          code: uncertain ? "UNCERTAIN" : failure.code,
        },
      );
    } finally {
      running = false;
      onPending(false);
    }
  }
  return {
    get busy() {
      return running;
    },
    get pending() {
      return pending;
    },
    refresh,
    session() {
      return request("/api/session");
    },
    auth(endpoint, fields = {}) {
      if (!["login", "register", "logout"].includes(endpoint))
        return Promise.reject(new RequestError("Unsupported account action."));
      return request("/api/" + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Ticket-Demo": "1" },
        body: JSON.stringify(fields),
      });
    },
    run(action, fields, role) {
      if (running)
        return Promise.reject(
          new RequestError("Please wait for the current request to finish.", {
            code: "BUSY",
          }),
        );
      if (pending && action !== "proof")
        return Promise.reject(
          new RequestError(
            "Resolve the previous request before making another change.",
            { code: "UNCERTAIN", uncertain: true },
          ),
        );
      const payload = { ...fields, action, role };
      if (action !== "proof") {
        payload.deploymentId ??= getDeploymentId();
        payload.requestId = idFactory();
        try {
          remember(payload);
        } catch (error) {
          return Promise.reject(error);
        }
      }
      return execute(payload, action === "proof");
    },
    retry() {
      if (!pending)
        return Promise.reject(
          new RequestError("There is no unresolved request.", {
            code: "NO_PENDING",
          }),
        );
      return execute(pending);
    },
  };
}
