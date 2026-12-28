import { RichText } from './Text.tsx'

/** Shows the price of the call against the equity you have. */
export function PriceBar({ needed, have }: { needed: number; have: number }) {
  const pct = (x: number) => `${Math.round(x * 100)}%`
  return (
    <div className="price">
      <div className="price-words">
        <span><RichText>Equity needed</RichText> <b>{pct(needed)}</b></span>
        <span><RichText>Equity against their range</RichText> <b>{pct(have)}</b></span>
      </div>
      <div className="price-track" aria-hidden="true">
        <div className="price-have" style={{ width: pct(have) }} />
        <div className="price-need" style={{ left: pct(needed) }} />
      </div>
    </div>
  )
}
