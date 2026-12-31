// src/components/system/developerSettings/shared/WipBadge.tsx
import React from 'react';
import { Badge } from '@/components/ui/badge';

export const WipBadge: React.FC = () => (
  <Badge size="xs" variant="amber" className="ml-2">
    WIP
  </Badge>
);
