// Push payload shape shared by the server and the service worker module.

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}
