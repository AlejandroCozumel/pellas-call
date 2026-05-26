declare module "mammoth/mammoth.browser.js" {
  type MammothInput = {
    arrayBuffer: ArrayBuffer;
  };

  type MammothResult = {
    value: string;
    messages: Array<{
      type: string;
      message: string;
    }>;
  };

  const mammoth: {
    convertToMarkdown(input: MammothInput): Promise<MammothResult>;
    extractRawText(input: MammothInput): Promise<MammothResult>;
  };

  export = mammoth;
}
