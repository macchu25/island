import type { Product } from '@chemimon/shared';
import { span } from '../market/span';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { ProductThumb } from '../products/ProductThumb';
import { Button, CardFooter, CountChip, HexFrame, PriceTag, Silhouette, TimeIcon } from '../ui';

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
            {locked
              ? <Silhouette><ProductThumb assetKey={product.assetKey} name={product.name} size={76} /></Silhouette>
              : <ProductThumb assetKey={product.assetKey} name={product.name} size={76} />}
          </HexFrame>
          <span className="ws-recipe-tag"><PriceTag>Giá sàn: {product.floorPrice} Xu</PriceTag></span>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className={`break-words font-display text-[1.1rem] font-semibold leading-tight ${locked ? 'text-fg-soft' : 'text-fg'}`}>
            {product.name}
          </p>
          <p className="break-words text-sm leading-snug text-fg-soft">Công thức chế tạo: {recipe}</p>
          <span className="flex flex-wrap gap-1.5">
            {ingredients.map((i) => (
              <CountChip key={i.chemicalId} label={formatFormula(i.formula)} have={i.have} need={i.need}
                thumb={<MonsterThumb assetKey={i.assetKey} color={i.color} formula={i.formula} size={40} />} />
            ))}
          </span>
          <p className="break-words text-sm leading-snug text-fg-soft">“{product.line}”</p>
        </div>
      </div>
      <CardFooter
        info={<>
          <TimeIcon size={26} />
          <span className="whitespace-nowrap text-sm tabular-nums text-fg-soft">Thời gian: {span(product.durationS * 1000)}</span>
        </>}
        action={product.unlocked ? (
          <Button variant="primary" disabled={busy || reason !== null} reason={reason ?? undefined} onClick={onStart}>Chế tạo</Button>
        ) : (
          <Button variant="buy" price={product.blueprintPrice} disabled={busy} onClick={onBuy}>Mua bản vẽ</Button>
        )} />
    </div>
  );
}
