declare module "*.txt" {
  const content: string;
  export default content;
}

declare module 'network-address' {
  function networkAddress(): string;
  export default networkAddress;
}
