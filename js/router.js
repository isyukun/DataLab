const SAFE_ROUTE_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function isSafeRouteName(name) {
  return typeof name === "string" && SAFE_ROUTE_RE.test(name);
}

function isDomElement(el) {
  return typeof Element !== "undefined" && el instanceof Element;
}

function extractCleanHashRoute(rawHash) {
  const withoutHash = String(rawHash || "").replace(/^#/, "").trim();
  const baseRoute = withoutHash.split(/[?&]/)[0].trim();
  if (!baseRoute || !isSafeRouteName(baseRoute)) {
    return null;
  }
  return baseRoute;
}

function safeReplaceHash(nextHash) {
  try {
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  } catch {
    // Abaikan jika replaceState dibatasi konteks keamanan browser
  }
}

export class Router {
  constructor(routes, defaultRoute = "data", options = {}) {
    this.routes = {};
    if (routes && typeof routes === "object") {
      Object.keys(routes).forEach((key) => {
        if (isSafeRouteName(key) && isDomElement(routes[key])) {
          this.routes[key] = routes[key];
        }
      });
    }

    this.defaultRoute =
      isSafeRouteName(defaultRoute) && Object.hasOwn(this.routes, defaultRoute)
        ? defaultRoute
        : Object.keys(this.routes)[0] || "data";

    this.currentRoute = null;
    this.onRouteChange =
      typeof options.onRouteChange === "function" ? options.onRouteChange : null;

    this._handleHashChange = () => this.resolve();
    window.addEventListener("hashchange", this._handleHashChange);
    window.addEventListener("popstate", this._handleHashChange);
  }

  init() {
    this.resolve();
  }

  navigate(routeName) {
    if (!isSafeRouteName(routeName) || !Object.hasOwn(this.routes, routeName)) {
      return false;
    }
    const nextHash = `#${routeName}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      this.resolve();
    }
    return true;
  }

  resolve() {
    const parsedRoute = extractCleanHashRoute(window.location.hash);
    const hasRoutes = Object.keys(this.routes).length > 0;
    const target =
      parsedRoute && Object.hasOwn(this.routes, parsedRoute)
        ? parsedRoute
        : this.defaultRoute;

    if (hasRoutes && parsedRoute !== target) {
      safeReplaceHash(`#${target}`);
    }

    const previousRoute = this.currentRoute;
    this.currentRoute = target;

    Object.entries(this.routes).forEach(([name, element]) => {
      if (!isDomElement(element)) return;
      const isActive = name === target;
      element.classList.toggle("is-active", isActive);
      element.hidden = !isActive;
    });

    document.querySelectorAll("[data-route-link]").forEach((link) => {
      const linkRoute = link.getAttribute("data-route-link");
      const isCurrent = isSafeRouteName(linkRoute) && linkRoute === target;
      link.classList.toggle("is-active", isCurrent);
      link.setAttribute("aria-current", isCurrent ? "page" : "false");
    });

    if (this.onRouteChange && previousRoute !== target) {
      this.onRouteChange(target, previousRoute);
    }
  }

  destroy() {
    window.removeEventListener("hashchange", this._handleHashChange);
    window.removeEventListener("popstate", this._handleHashChange);
  }
}