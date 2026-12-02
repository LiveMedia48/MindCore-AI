import "@solidjs/web";

// The remaining custom elements own their children and behavior during the page cutover.
declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "mindcore-plugin-manager": HTMLAttributes<HTMLElement>;
      "mindcore-plugin-catalog-skeleton": HTMLAttributes<HTMLElement>;
      "mindcore-plugin-settings-editor": HTMLAttributes<HTMLElement>;
      "mindcore-plugin-credential-editor": HTMLAttributes<HTMLElement>;
    }
  }
}
