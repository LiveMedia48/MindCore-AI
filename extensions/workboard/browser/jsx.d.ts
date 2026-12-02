import "@solidjs/web";

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "mindcore-modal-actions": HTMLAttributes<HTMLElement>;
      "workboard-inline-text": HTMLAttributes<HTMLElement>;
      "mindcore-workboard-session-status": HTMLAttributes<HTMLElement>;
      "mindcore-workboard-toast": HTMLAttributes<HTMLElement>;
    }
  }
}
