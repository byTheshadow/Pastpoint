import { AppPane } from "@apps/_shared/AppPane";
import { GuidanceFields } from "./GuidanceFields";
import { PromptPreview } from "./PromptPreview";
import { PaperHeader } from "../../ui/PaperHeader";

export function PromptsPage() {
  return <AppPane appId="prompts">
    <PaperHeader title="提示词" lede="管理人格、写作指导，查看最近一次实际组装的提示词。" />
    <GuidanceFields />
    <PromptPreview />
  </AppPane>;
}

export default PromptsPage;
