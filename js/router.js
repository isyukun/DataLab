export class Router {
  constructor(routes, defaultRoute = "data") {
    this.routes = routes;
    this.defaultRoute = defaultRoute;
    this.currentRoute = null;

    window.addEventListener("hashchange", () => this.resolve());
  }

  init() {
    this.resolve();
  }

  navigate(routeName) {
    if (!this.routes[routeName]) return;
    window.location.hash = `#${routeName}`;
  }

  resolve() {
    const hash = window.location.hash.replace(/^#/, "").trim();
    const target = this.routes[hash] ? hash : this.defaultRoute;
    this.currentRoute = target;

    Object.entries(this.routes).forEach(([name, element]) => {
      if (!element) return;
      const isActive = name === target;
      element.classList.toggle("is-active", isActive);
      element.hidden = !isActive;
    });

    document.querySelectorAll("[data-route-link]").forEach((link) => {
      const isCurrent = link.getAttribute("data-route-link") === target;
      link.classList.toggle("is-active", isCurrent);
      link.setAttribute("aria-current", isCurrent ? "page" : "false");
    });
  }
}