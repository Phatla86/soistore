# Security Spec — SỢI Studio Firestore Rules

## 1. Data Invariants
1. Customers can browse active `/products`, active `/vouchers`, and visible `/reviews`.
2. Customer PII (`/users/{userId}`) and cart items (`/users/{userId}/cartItems/{itemId}`) are strictly isolated to `request.auth.uid == userId` (or verified Admin for profile support).
3. Customers cannot self-assign admin privileges: `/admins/{adminUid}` can only be written by the bootstrapped verified owner email (`phatla1456@gmail.com` with `email_verified == true`), and `/users/{userId}` forbids any `role` or `isAdmin` shadow field.
4. Orders (`/orders/{orderId}`) must be created with `userId == request.auth.uid`, `status == 'pending'`, valid payment method/status, optional `wholesaleDiscount >= 0`, and `createdAt == request.time`. Customers can only cancel their own `pending` orders (`affectedKeys().hasOnly(['status', 'updatedAt'])`). Once `delivered` or `cancelled`, non-admins cannot mutate the order.
5. Products (`/products/{productId}`) enforce manager/owner write access for catalog fields including optional `costPrice` (0..50,000,000 VND) and ShopInfo wholesale/notification settings (`/settings/shop`). Cart items (`/users/{userId}/cartItems/{itemId}`) constrain quantities to `1..200` for wholesale support.
6. Reviews (`/reviews/{reviewId}`) must reference an existing product (`exists(/databases/$(database)/documents/products/$(incoming().productId))`), match `userId == request.auth.uid`, and constrain `rating` to 1..5.

## 2. The Dirty Dozen Malicious Payloads
1. Unauthenticated write to `/products/p1` -> `PERMISSION_DENIED`.
2. Verified customer attempting to create `/admins/{attackerUid}` -> `PERMISSION_DENIED`.
3. Spoofed admin email with `email_verified: false` accessing `/orders` -> `PERMISSION_DENIED`.
4. Customer adding shadow field `isAdmin: true` to `/users/{uid}` -> `PERMISSION_DENIED`.
5. Customer reading another user's `/users/{victimUid}` PII -> `PERMISSION_DENIED`.
6. Customer listing `/orders` without scoping `userId == request.auth.uid` -> `PERMISSION_DENIED`.
7. Customer creating order with forged `userId: 'victim'` -> `PERMISSION_DENIED`.
8. Customer creating order with `status: 'delivered'` (state shortcut) -> `PERMISSION_DENIED`.
9. Customer updating own order `total: 0` -> `PERMISSION_DENIED`.
10. Customer creating review with forged `productId: 'nonexistent'` -> `PERMISSION_DENIED`.
11. Customer creating review with `rating: 99` or 5KB comment -> `PERMISSION_DENIED`.
12. Document ID poisoning (200-char ID or invalid characters) on `/orders/{badId}` -> `PERMISSION_DENIED`.
