'use client';

import { RobotPairingManager } from '@/components/robots/RobotPairingManager';

export const dynamic = 'force-dynamic';

export default function RobotPairingPage() {
  return (
    <RobotPairingManager
      headingPrefix="Operations · Robot pairing"
      heading="Pair a robot"
      intro="Create a one-time code to connect a robot to a project you own."
    />
  );
}
