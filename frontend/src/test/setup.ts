import "@testing-library/jest-dom";

// Polyfill ResizeObserver and basic WebGL/canvas stubs for jsdom component tests
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock;

