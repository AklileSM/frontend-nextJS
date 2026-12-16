'use client';

import { RobotPairingManager } from '@/components/robots/RobotPairingManager';

export const dynamic = 'force-dynamic';

export default function AdminRobotPairingsPage() {
  return (
    <RobotPairingManager
      headingPrefix="Admin · Robot pairing"
      heading="Pairing tokens"
      intro="Create a one-time code to connect a robot to SiteScope. Administrators see the codes for every project."
    />
  );
}
