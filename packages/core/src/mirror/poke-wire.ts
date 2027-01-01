/** A part of the window as a test clicks, types or chooses it, as a person would: one of these at a time. */
export type Poke = {
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  seconds?: number;
  right?: boolean;
  hover?: boolean;
  clickOn?: string;
  clickRow?: string;
  menu?: string;
  key?: string;
  text?: string;
  button?: string;
  done?: boolean;
  pane?: number;
  journey?: string;
  control?: string;
  link?: string;
  app?: string;
  push?: Record<string, unknown>;
  /** A picture of the device's Send panel to this file, as it stands beside its window: in the test build alone. */
  sendPanel?: string;
  /** A frame's file or a Figma link compared in the Design pane, as one dropped on the window is. */
  design?: string;
  condition?: string;
  value?: string;
  issue?: string | number;
  /** A real click on the Views pane where a point of the screen is drawn, faced straight, at a spread where given. */
  viewsAt?: { x: number; y: number; spread?: number };
  click?: string;
  board?: boolean;
  ask?: string;
  fill?: string;
  folder?: string;
  /** The `old` build or the `new` one to compare, by its `file`, as an open panel or a drop gives it. */
  build?: 'old' | 'new';
  file?: string;
  press?: string;
  name?: string;
  id?: string;
  /** A page to open as Run Flows' Open does. */
  page?: string;
  /** A HAR file to open as File › Open… does with no device chosen. */
  openHar?: string;
  /**
   * A place of the hub by its title, as Help's links reach one, with no click: a suite's window is never key, and a
   * table chooses no row on a click posted to a window that is not.
   */
  place?: string;
};
