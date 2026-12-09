import { notFound } from 'next/navigation';
import { requireRole } from '@/features/authentication/guards';
import { getDesignWorkspace } from '@/features/designs/design-service';
import { listFabricsForStudent } from '@/features/designs/fabric-service';
import { getStorageStatus } from '@/features/storage';
import { getAiStatus } from '@/features/ai/registry';
import StudioShell from '@/components/layout/StudioShell';
import DesignWorkspace from '@/components/designs/workspace/DesignWorkspace';

export const metadata = {
  title: 'Design Studio — RIXA Studio',
};

export default async function DesignWorkspacePage({ params, searchParams }) {
  const user = await requireRole(['STUDENT']);
  const { designId } = await params;
  const query = await searchParams;
  const [design, fabrics] = await Promise.all([
    getDesignWorkspace(user.id, designId),
    listFabricsForStudent(user.id),
  ]);
  if (!design) notFound();

  return (
    <StudioShell
      user={user}
      pageTitle="Design Studio"
      breadcrumbs={[
        { label: 'RIXA Studio', href: '/student/dashboard' },
        { label: 'My Designs', href: '/student/designs' },
        { label: design.name },
      ]}
    >
      <DesignWorkspace
        key={design.id}
        initialDesign={design}
        initialFabrics={fabrics}
        storage={getStorageStatus()}
        ai={getAiStatus()}
        initialTab={typeof query?.tab === 'string' ? query.tab : 'overview'}
        initialVersionId={typeof query?.version === 'string' ? query.version : null}
      />
    </StudioShell>
  );
}
