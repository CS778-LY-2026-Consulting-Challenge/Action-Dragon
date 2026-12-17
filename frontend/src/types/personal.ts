export interface PublicUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}
export interface Dashboard {
  user: PublicUser;
  totalCards: number;
  openRequests: number;
  recentItems: {
    id: string;
    cardName: string;
    imageUrl: string | null;
    quantity: number;
    createdAt: string;
  }[];
}
export interface Message {
  unread?: boolean;
  id: string;
  tradeRequestId: string;
  senderId: string;
  content: string;
  createdAt: string;
}
