import CourtPipeWorkspace from '@/components/CourtPipeWorkspace';
import { createUiSessionToken } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const apiSessionToken = createUiSessionToken();
  return <CourtPipeWorkspace apiSessionToken={apiSessionToken} />;
}
