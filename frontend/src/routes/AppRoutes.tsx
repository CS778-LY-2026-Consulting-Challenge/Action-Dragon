import { Routes, Route, Link } from 'react-router-dom';
import { AppShell } from '../layouts/AppShell';
import { HomePage } from '../pages/home/HomePage';
import { LoginPage } from '../pages/login/LoginPage';
import { ProfilePage } from '../pages/profile/ProfilePage';
import { SearchPage } from '../pages/search/SearchPage';
import { CardDetailsPage } from '../pages/card-details/CardDetailsPage';
import { CollectionPage } from '../pages/collection/CollectionPage';
import { WishlistPage } from '../pages/wishlist/WishlistPage';
import { ImportPage } from '../pages/import/ImportPage';
import { NearbyPage } from '../pages/nearby/NearbyPage';
import { TradesPage } from '../pages/trades/TradesPage';
import { TradeDetailsPage } from '../pages/trade-details/TradeDetailsPage';
import { ChatsPage } from '../pages/chats/ChatsPage';
import { ChatPage } from '../pages/chat/ChatPage';
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/cards/:oracleId" element={<CardDetailsPage />} />
        <Route path="/collection" element={<CollectionPage />} />
        <Route path="/wishlist" element={<WishlistPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/nearby" element={<NearbyPage />} />
        <Route path="/trades" element={<TradesPage />} />
        <Route path="/trades/:id" element={<TradeDetailsPage />} />
        <Route path="/chats" element={<ChatsPage />} />
        <Route path="/trades/:id/chat" element={<ChatPage />} />
        <Route
          path="*"
          element={
            <section>
              <h1>Page not found</h1>
              <Link to="/">Return home</Link>
            </section>
          }
        />
      </Route>
    </Routes>
  );
}
