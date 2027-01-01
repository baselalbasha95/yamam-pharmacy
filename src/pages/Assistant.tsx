import { useSettings } from '../settings';
import { Help } from '../components/Help';
import { useNav } from '../App';
import { ChatPanel } from '../components/AIChat';

export default function Assistant() {
  const { L } = useSettings();
  const { go } = useNav();
  return (
    <>
      <div className="head"><h1>{L('المساعد الذكي', 'AI assistant')}<Help id="ai.do" /></h1></div>
      <ChatPanel onSettings={() => go('settings', 'devices')} onShortages={() => go('customers', 'shortages')} />
    </>
  );
}
