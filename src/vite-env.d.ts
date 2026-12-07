/// <reference types="vite/client" />

declare module '*.nvl?raw' {
  const content: string;
  export default content;
}
