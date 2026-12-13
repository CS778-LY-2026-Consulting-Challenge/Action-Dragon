import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { listCollection } from '../../api/items';
import { CardThumb } from '../../components/CardThumb';
import { Icon, type IconName } from '../../components/Icons';
import type { CollectionItem } from '../../types/api';
import { printingLabel } from '../card-details/printings';
import { CONDITIONS, finishLabel } from './ItemFields';

type Status = 'loading' | 'ready' | 'signedOut' | 'failed';

/**
 * My collection, in the four states from the Figma screens: loading, error,
 * empty and the list. Read only for now; editing a row comes next sprint.
 * 我的收藏，对应 Figma 的四种状态：加载、出错、空、列表。
 * 目前只读；每行的编辑、删除放到下个 Sprint。
 */

export function CollectionPage() {
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  // The first page. Try again starts over from the top.
  // 第一页。点 Try again 会从头重新加载。
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setMoreFailed(false);
    listCollection(null, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
        setStatus('ready');
      },
      (e) => {
        if (controller.signal.aborted) return;
        setStatus(e instanceof ApiError && e.status === 401 ? 'signedOut' : 'failed');
      },
    );
    return () => controller.abort();
  }, [attempt]);

  // A failed "Load more" keeps the cards already shown.
  // 「Load more」失败时，已经显示的卡不会被清掉。
  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await listCollection(nextCursor);
      setItems((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }

  const hasCards = status === 'ready' && items.length > 0;
  // Totals cover the pages loaded so far; "+" says there are more.
  // 总数只算已加载的几页；还有下一页时加「+」。
  const more = nextCursor ? '+' : '';
  const totalCards = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalTradeable = items.reduce((sum, item) => sum + item.tradeQuantity, 0);

  return (
    <section className="max-w-[1080px]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="!mb-1">My collection</h1>
          {hasCards && (
            <p className="text-muted">
              {totalCards}
              {more} {totalCards === 1 && !more ? 'card' : 'cards'} ·{' '}
              <span className="font-semibold text-violet-bright">
                {totalTradeable}
                {more} tradeable
              </span>
            </p>
          )}
        </div>
        {hasCards && (
          <Link to="/search" className="button button-primary">
            <Icon name="plus" className="h-4 w-4" />
            Add card
          </Link>
        )}
      </div>

      {status === 'loading' && <LoadingList />}

      {status === 'signedOut' && (
        <Message
          icon="info"
          title="Sign in to see your collection"
          body="Your cards are saved to your account, so you can pick up
  where you left off."
        >
          <Link to="/login" className="button button-primary">
            Sign in
          </Link>
        </Message>
      )}

      {status === 'failed' && (
        <Message
          icon="alert"
          tone="error"
          title="We could not load your cards"
          body="The connection dropped before your collection came through.
  Nothing has been lost — your cards are still saved."
        >
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="button button-primary"
          >
            <Icon name="refresh" className="h-4 w-4" />
            Try again
          </button>
        </Message>
      )}

      {status === 'ready' && items.length === 0 && (
        <Message
          icon="layers"
          title="Your collection is empty"
          body="Add what you own, then mark the spares you are happy to
  trade. Start with one card — details can come later."
        >
          <Link to="/search" className="button button-primary">
            <Icon name="search" className="h-4 w-4" />
            Search and add a card
          </Link>
        </Message>
      )}

      {hasCards && (
        <>
          <ul className="mt-6 grid gap-3 md:grid-cols-2">
            {items.map((item) => (
              <li key={item.id}>
                <ItemCard item={item} />
              </li>
            ))}
          </ul>
          {nextCursor && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="button button-secondary"
              >
                {loadingMore && (
                  <Icon
                    name="spinner"
                    className="h-4 w-4
  animate-spin"
                  />
                )}
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
              {moreFailed && (
                <p role="alert" className="text-sm text-danger">
                  Couldn’t load more cards. Try again.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * One holding: the card, its printing, how it is kept, and how many are
 * offered. Labels match the add dialog, and never rely on colour alone.
 *
 * 一行持有记录：哪张卡、哪个印次、什么状态、拿出来换几张。
 * 文字和添加弹窗一致，而且不只靠颜色区分。
 */
function ItemCard({ item }: { item: CollectionItem }) {
  const finish = item.finish === 'UNKNOWN' ? 'Finish: Not sure' : finishLabel(item.finish);
  const condition =
    item.condition === 'UNKNOWN'
      ? 'Condition: Not sure'
      : (CONDITIONS.find((option) => option.value === item.condition)?.label ?? item.condition);

  return (
    <article
      className="relative flex h-full gap-3 rounded-[17px] border
  border-line
  bg-[linear-gradient(145deg,rgba(255,255,255,.065),rgba(255,255,255,.018))]
  p-3 shadow-[inset_0_1px_rgba(255,255,255,.09),0_10px_26px_rgba(0,0,0,.13)]
  transition hover:border-[rgba(169,155,255,.35)]"
    >
      <CardThumb
        key={item.card.imageUrl}
        url={item.card.imageUrl}
        name={item.card.name}
        className="h-[84px] w-[60px] shrink-0"
      />
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-display text-lg font-bold">
          {/* The whole card opens Card details with this printing selected.
           */}
          {/* 整张卡片都能点，打开卡片详情，并选中这个印次。 */}
          <Link
            to={`/cards/${item.card.oracleId}?printing=${item.card.id}`}
            className="after:absolute after:inset-0 after:rounded-[17px]"
          >
            {item.card.name}
          </Link>
        </h3>
        <p
          className="mt-0.5 truncate font-mono text-xs
  text-muted"
        >
          {printingLabel(item.card)}
        </p>
        <p className="mt-2 flex flex-wrap gap-1.5">
          <Chip icon={item.finish === 'FOIL' ? 'sparkle' : undefined}>{finish}</Chip>
          <Chip>{condition}</Chip>
          {item.language && item.language !== 'en' && <Chip>{item.language.toUpperCase()}</Chip>}
          {!item.printingConfirmed && <Chip icon="info">Printing not confirmed</Chip>}
          {item.inDeck && <Chip icon="layers">In a deck</Chip>}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-display text-lg font-bold">×{item.quantity}</p>
        <p
          className={`text-xs ${item.tradeQuantity > 0 ? 'font-semibold text-violet-bright' : 'text-subtle'}`}
        >
          {item.tradeQuantity} tradeable
        </p>
      </div>
    </article>
  );
}

function Chip({ icon, children }: { icon?: IconName; children: ReactNode }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border
  border-line px-1.5 py-0.5 text-xs text-muted"
    >
      {icon && <Icon name={icon} className="h-3 w-3" />}
      {children}
    </span>
  );
}

function LoadingList() {
  return (
    <>
      <p role="status" className="mt-6 text-sm text-muted">
        Loading your collection…
      </p>
      <ul aria-hidden="true" className="mt-3 grid gap-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="glass-panel flex gap-3 rounded-[17px] p-3">
            <div className="skeleton h-[84px] w-[60px] rounded-md" />
            <div className="flex-1 space-y-2 py-1">
              <div className="skeleton h-4 w-1/2 rounded" />
              <div className="skeleton h-3 w-1/3 rounded" />
              <div className="skeleton h-3 w-1/4 rounded" />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Message({
  icon,
  tone = 'neutral',
  title,
  body,
  children,
}: {
  icon: IconName;
  tone?: 'neutral' | 'error';
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className="mt-8 flex min-h-[330px] max-w-[640px] flex-col items-center
  justify-center rounded-[18px] border border-dashed border-line-strong px-6
  text-center"
    >
      <span
        className={`flex h-[52px] w-[52px] items-center justify-center
  rounded-full ${
    tone === 'error'
      ? 'bg-[rgba(255,112,91,.1)] text-[#ff9a83]'
      : 'bg-[rgba(139,120,255,.12)] text-[#a89aff]'
  }`}
      >
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <h2 className="mt-4 font-display text-xl font-bold">{title}</h2>
      <p className="mt-2 max-w-sm text-muted">{body}</p>
      <div
        className="mt-5 flex flex-wrap justify-center
  gap-2"
      >
        {children}
      </div>
    </div>
  );
}
