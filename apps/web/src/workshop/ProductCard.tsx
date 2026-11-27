import type { Product } from '@chemimon/shared';
import { span } from '../market/span';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { ProductThumb } from '../products/ProductThumb';
import { Button, HexFrame, PriceTag, TimeIcon } from '../ui';

export type ProductView = Product & { unlocked: boolean };

/** One ingredient of a recipe, resolved for the card: what it is, how many the recipe needs, how many the player has. */
export interface IngredientView {
  chemicalId: string;
  formula: string;
  assetKey: string;
  color: string;
  need: number;
  have: number;
}

/**
 * One recipe in the workshop's recipe bank. The product stands in a hex pod with its floor price on the pod's base;
 * next to it the name, the recipe line, the ingredients as small monster pictures with have/need, and the use line;
 * the footer holds the craft time and the action.
 * Unlocked: "Chế tạo" (locked with its reason when short or when every bay is busy). Locked: an encrypted blueprint,
 * a steel frame with a lock over the darkened picture, and the lime "Mua bản vẽ" with its price.
 */
export function ProductCard({ product, ingredients, canCraft, slotsFull, busy, onStart, onBuy }: {
  product: ProductView;
  ingredients: IngredientView[];
  canCraft: boolean;
  slotsFull: boolean;
  busy: boolean;
  onStart(): void;
  onBuy(): void;
}) {
  const recipe = ingredients.map((i) => `${i.need} ${formatFormula(i.formula)}`).join(', ');
  const reason = !canCraft ? 'Thiếu nguyên liệu' : slotsFull ? 'Hết chỗ' : null;
  const locked = !product.unlocked;
  return (
    <div data-testid="product" role="group" aria-label={product.name} data-locked={locked ? '' : undefined}
      className={`ws-recipe hud-panel ${locked ? 'hud-panel--muted' : ''} flex min-w-0 flex-col`}>
      <div className="ws-recipe-main">
        <div className="ws-recipe-pod">
          <span aria-hidden="true" className="ws-recipe-pad" />
          <HexFrame size="lg" tone={locked ? 'muted' : 'accent'}>
            <span className={locked ? 'ws-recipe-pic ws-recipe-pic--locked' : 'ws-recipe-pic'}>
              <ProductThumb assetKey={product.assetKey} name={product.name} size={76} />
            </span>
          </HexFrame>
          {locked && <LockBadge />}
          <span className="ws-recipe-tag"><PriceTag>Giá sàn: {product.floorPrice} Xu</PriceTag></span>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className={`break-words font-display text-[1.1rem] font-semibold leading-tight ${locked ? 'text-fg-soft' : 'text-fg'}`}>
            {product.name}
          </p>
          <p className="break-words text-sm leading-snug text-fg-soft">Công thức chế tạo: {recipe}</p>
          <span className="flex flex-wrap gap-1.5">
            {ingredients.map((i) => <Ingredient key={i.chemicalId} item={i} />)}
          </span>
          <p className="break-words text-sm leading-snug text-fg-soft">“{product.line}”</p>
        </div>
      </div>
      <div className="ws-recipe-foot">
        <span className="flex min-h-12 min-w-0 flex-1 items-center gap-2">
          <TimeIcon size={26} />
          <span className="whitespace-nowrap text-sm tabular-nums text-fg-soft">Thời gian: {span(product.durationS * 1000)}</span>
        </span>
        {product.unlocked ? (
          <Button variant="primary" disabled={busy || reason !== null} reason={reason ?? undefined} onClick={onStart}
            className="ws-recipe-act">Chế tạo</Button>
        ) : (
          <Button variant="buy" price={product.blueprintPrice} disabled={busy} onClick={onBuy}
            className="ws-recipe-act">Mua bản vẽ</Button>
        )}
      </div>
    </div>
  );
}

/**
 * An ingredient: the monster in a small hex and "have/need". Enough: lime count. Short: magenta frame, a "!" mark and
 * a magenta count, so it reads without colour too. Read aloud as "Al 1/2".
 */
function Ingredient({ item }: { item: IngredientView }) {
  const short = item.have < item.need;
  const formula = formatFormula(item.formula);
  return (
    <span role="img" aria-label={`${formula} ${item.have}/${item.need}`} data-short={short ? '' : undefined}
      className={`ws-ing ${short ? 'ws-ing--short' : ''}`}>
      <HexFrame size="sm" tone={short ? 'alert' : 'accent'}>
        <MonsterThumb assetKey={item.assetKey} color={item.color} formula={item.formula} size={40} />
      </HexFrame>
      <span aria-hidden="true" className="ws-ing-count">
        {short && <span className="hud-mark ws-ing-mark">!</span>}
        <span>{item.have}/{item.need}</span>
      </span>
    </span>
  );
}

/** Lock over a blueprint's picture: a padlock on a dark cut-corner chip. */
function LockBadge() {
  return (
    <span aria-hidden="true" className="ws-lock">
      <svg width="16" height="18" viewBox="0 0 16 18">
        <path d="M4.5 8V5.5a3.5 3.5 0 0 1 7 0V8" fill="none" strokeWidth="1.8" style={{ stroke: 'var(--fg-soft)' }} />
        <rect x="2" y="8" width="12" height="9" rx="1" style={{ fill: 'var(--fg-soft)' }} />
        <rect x="7.2" y="11" width="1.6" height="3.4" style={{ fill: 'var(--abyss)' }} />
      </svg>
    </span>
  );
}
