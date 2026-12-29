import { AppPane } from "@apps/_shared/AppPane";
import { Link } from "react-router-dom";
import { GuidanceFields } from "./GuidanceFields";
import { PromptPreview } from "./PromptPreview";
import { ChevronLeft, Sparkles } from "../../ui/icons";
import "./prompts.css";

export function PromptsPage() {
  return <AppPane appId="prompts">
    <div className="prompt-workshop">
      <Link className="prompt-back" to="/"><ChevronLeft size={15} />返回主页</Link>
      <header className="prompt-hero">
        <span className="prompt-eyebrow">PERSONAL STUDIO</span>
        <h1>提示词</h1>
        <p>让人格有自己的轮廓，让文字有自己的呼吸。</p>
        <span className="prompt-orb" aria-hidden="true"><Sparkles size={35} /></span>
      </header>
      <GuidanceFields />
      <PromptPreview />
    </div>
  </AppPane>;
}
export default PromptsPage;
