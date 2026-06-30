/**
 * Pixel-art SVG sprites for the four vocations.
 *
 * Each sprite is drawn on a 16x16 logical grid with chunky `<rect>` pixels and
 * `image-rendering: pixelated` so it stays crisp at any scale. Colours are kept
 * inside the brown/orange Tibia palette while still letting each class read at
 * a glance (blue knight, green paladin, red sorcerer, lime druid).
 */

import { cn } from '@/lib/utils';
import type { Vocation } from '@/lib/tibia/vocations';

interface Props {
  vocation: Vocation;
  size?: number;
  className?: string;
  /** Mirror horizontally so the sprite faces the opposite direction. */
  flip?: boolean;
}

const PIXEL = 1;

export function VocationSprite({ vocation, size = 96, className, flip = false }: Props) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      className={cn('pixel-sprite', className)}
      style={{ imageRendering: 'pixelated', transform: flip ? 'scaleX(-1)' : undefined }}
      shapeRendering="crispEdges"
    >
      {SPRITES[vocation]()}
    </svg>
  );
}

interface PixelProps {
  x: number;
  y: number;
  fill: string;
  w?: number;
  h?: number;
}

function P({ x, y, fill, w = 1, h = 1 }: PixelProps) {
  return <rect x={x} y={y} width={w * PIXEL} height={h * PIXEL} fill={fill} />;
}

const SPRITES: Record<Vocation, () => React.ReactElement> = {
  knight: () => (
    <g>
      {/* helmet */}
      <P x={5} y={1} fill="#7a7a82" w={6} h={1} />
      <P x={4} y={2} fill="#9aa0a8" w={8} h={2} />
      <P x={4} y={2} fill="#5a5a62" />
      <P x={11} y={2} fill="#5a5a62" />
      {/* visor slit */}
      <P x={5} y={3} fill="#1b1208" w={6} h={1} />
      <P x={6} y={3} fill="#f5b256" />
      <P x={9} y={3} fill="#f5b256" />
      {/* plume */}
      <P x={7} y={0} fill="#c94a3b" w={2} h={1} />
      {/* shoulders */}
      <P x={3} y={4} fill="#7a7a82" w={10} h={1} />
      {/* chest plate */}
      <P x={4} y={5} fill="#9aa0a8" w={8} h={4} />
      <P x={5} y={6} fill="#c0c4cc" w={2} h={1} />
      <P x={9} y={6} fill="#c0c4cc" w={2} h={1} />
      <P x={7} y={5} fill="#3a5fb6" w={2} h={4} />
      {/* belt */}
      <P x={4} y={9} fill="#5a3a1a" w={8} h={1} />
      {/* legs */}
      <P x={5} y={10} fill="#7a7a82" w={2} h={4} />
      <P x={9} y={10} fill="#7a7a82" w={2} h={4} />
      {/* boots */}
      <P x={4} y={14} fill="#3a2614" w={3} h={2} />
      <P x={9} y={14} fill="#3a2614" w={3} h={2} />
      {/* shield (left) */}
      <P x={1} y={6} fill="#c89a3a" w={2} h={5} />
      <P x={1} y={6} fill="#5a3a1a" w={2} h={1} />
      <P x={1} y={10} fill="#5a3a1a" w={2} h={1} />
      <P x={1} y={8} fill="#c94a3b" w={2} h={1} />
      {/* sword (right) */}
      <P x={13} y={2} fill="#c0c4cc" />
      <P x={13} y={3} fill="#e8eaee" />
      <P x={13} y={4} fill="#c0c4cc" />
      <P x={13} y={5} fill="#e8eaee" />
      <P x={13} y={6} fill="#c0c4cc" />
      <P x={12} y={7} fill="#c89a3a" w={3} h={1} />
      <P x={13} y={8} fill="#5a3a1a" w={1} h={2} />
    </g>
  ),
  paladin: () => (
    <g>
      {/* hood / hat */}
      <P x={5} y={1} fill="#2a5a2a" w={6} h={1} />
      <P x={4} y={2} fill="#3a7a3a" w={8} h={2} />
      <P x={6} y={2} fill="#1a3a1a" />
      <P x={9} y={2} fill="#1a3a1a" />
      {/* face */}
      <P x={5} y={4} fill="#d8a878" w={6} h={1} />
      <P x={6} y={4} fill="#1b1208" />
      <P x={9} y={4} fill="#1b1208" />
      {/* tunic */}
      <P x={4} y={5} fill="#3a7a3a" w={8} h={4} />
      <P x={7} y={5} fill="#c89a3a" w={2} h={4} />
      <P x={4} y={5} fill="#2a5a2a" />
      <P x={11} y={5} fill="#2a5a2a" />
      {/* belt */}
      <P x={4} y={9} fill="#5a3a1a" w={8} h={1} />
      {/* legs */}
      <P x={5} y={10} fill="#5a3a1a" w={2} h={4} />
      <P x={9} y={10} fill="#5a3a1a" w={2} h={4} />
      {/* boots */}
      <P x={4} y={14} fill="#3a2614" w={3} h={2} />
      <P x={9} y={14} fill="#3a2614" w={3} h={2} />
      {/* bow (right side) */}
      <P x={13} y={2} fill="#5a3a1a" />
      <P x={14} y={3} fill="#5a3a1a" />
      <P x={14} y={4} fill="#5a3a1a" />
      <P x={14} y={5} fill="#5a3a1a" />
      <P x={14} y={6} fill="#5a3a1a" />
      <P x={14} y={7} fill="#5a3a1a" />
      <P x={13} y={8} fill="#5a3a1a" />
      {/* bowstring */}
      <P x={13} y={3} fill="#f3e6c4" />
      <P x={13} y={7} fill="#f3e6c4" />
      <P x={12} y={4} fill="#f3e6c4" />
      <P x={12} y={5} fill="#f3e6c4" />
      <P x={12} y={6} fill="#f3e6c4" />
      {/* arrow */}
      <P x={11} y={5} fill="#c0c4cc" w={1} h={1} />
      {/* quiver hint */}
      <P x={2} y={6} fill="#5a3a1a" w={1} h={3} />
      <P x={2} y={6} fill="#c89a3a" />
    </g>
  ),
  sorcerer: () => (
    <g>
      {/* tall pointy hat */}
      <P x={7} y={0} fill="#7a1a2a" w={2} h={1} />
      <P x={6} y={1} fill="#7a1a2a" w={4} h={1} />
      <P x={5} y={2} fill="#a02030" w={6} h={1} />
      <P x={4} y={3} fill="#a02030" w={8} h={1} />
      <P x={4} y={3} fill="#5a0a14" />
      <P x={11} y={3} fill="#5a0a14" />
      {/* hat band */}
      <P x={4} y={4} fill="#c89a3a" w={8} h={1} />
      {/* face */}
      <P x={5} y={5} fill="#d8a878" w={6} h={1} />
      <P x={6} y={5} fill="#1b1208" />
      <P x={9} y={5} fill="#1b1208" />
      {/* beard */}
      <P x={5} y={6} fill="#e8eaee" w={6} h={1} />
      {/* robe */}
      <P x={3} y={7} fill="#7a1a2a" w={10} h={6} />
      <P x={3} y={7} fill="#5a0a14" />
      <P x={12} y={7} fill="#5a0a14" />
      <P x={7} y={8} fill="#c89a3a" w={2} h={4} />
      <P x={6} y={10} fill="#f5b256" w={4} h={1} />
      {/* boots */}
      <P x={4} y={13} fill="#3a2614" w={3} h={3} />
      <P x={9} y={13} fill="#3a2614" w={3} h={3} />
      {/* wand */}
      <P x={1} y={3} fill="#5a3a1a" />
      <P x={1} y={4} fill="#5a3a1a" />
      <P x={1} y={5} fill="#5a3a1a" />
      <P x={1} y={6} fill="#5a3a1a" />
      <P x={1} y={2} fill="#a02030" />
      <P x={0} y={2} fill="#f5b256" />
      <P x={2} y={2} fill="#f5b256" />
      <P x={1} y={1} fill="#f5b256" />
    </g>
  ),
  druid: () => (
    <g>
      {/* hood */}
      <P x={5} y={1} fill="#2a5a1a" w={6} h={1} />
      <P x={4} y={2} fill="#3a8a2a" w={8} h={3} />
      <P x={4} y={2} fill="#1a4a0a" />
      <P x={11} y={2} fill="#1a4a0a" />
      {/* face under hood */}
      <P x={5} y={5} fill="#d8a878" w={6} h={1} />
      <P x={6} y={5} fill="#1b1208" />
      <P x={9} y={5} fill="#1b1208" />
      {/* beard */}
      <P x={5} y={6} fill="#c0c4cc" w={6} h={1} />
      {/* robe */}
      <P x={3} y={7} fill="#3a8a2a" w={10} h={6} />
      <P x={3} y={7} fill="#1a4a0a" />
      <P x={12} y={7} fill="#1a4a0a" />
      <P x={7} y={8} fill="#c89a3a" w={2} h={4} />
      {/* leaf trim */}
      <P x={6} y={12} fill="#5fb83b" w={4} h={1} />
      {/* boots */}
      <P x={4} y={13} fill="#3a2614" w={3} h={3} />
      <P x={9} y={13} fill="#3a2614" w={3} h={3} />
      {/* staff with crystal */}
      <P x={14} y={1} fill="#5fb83b" />
      <P x={13} y={1} fill="#71b86c" />
      <P x={14} y={0} fill="#a8e07a" />
      <P x={14} y={2} fill="#5a3a1a" />
      <P x={14} y={3} fill="#5a3a1a" />
      <P x={14} y={4} fill="#5a3a1a" />
      <P x={14} y={5} fill="#5a3a1a" />
      <P x={14} y={6} fill="#5a3a1a" />
      <P x={14} y={7} fill="#5a3a1a" />
      <P x={14} y={8} fill="#5a3a1a" />
      <P x={14} y={9} fill="#5a3a1a" />
    </g>
  ),
};

export default VocationSprite;
