# Kế Hoạch Sync Điểm từ Excel SharePoint

## 1. Tổng Quan

Hệ thống đồng bộ điểm từ file Excel trên SharePoint vào MongoDB database.

## 2. API Endpoints

### 2.1 Sync từ Excel (Host - room-level)

**Endpoint:** `POST /api/rooms/:code/sync-excel`

**Role:** Host của phòng

**Body:**
```json
{
  "excelUrl": "https://sharepoint.com/...",
  "playerNames": ["Hoàng Bách", "Nguyễn Văn A", "Trần Thị B"]
}
```

**Response:**
```json
{
  "success": true,
  "processed": 3,
  "updated": 2,
  "notFound": 1,
  "notFoundNames": ["Trần Thị B"]
}
```

**Logic:**
- Chỉ sync điểm cho những người có trong `playerNames`
- Nếu người chơi có trong Excel và trong phòng -> update điểm
- Nếu người chơi có trong Excel nhưng KHÔNG có trong phòng -> bỏ qua
- Trả về danh sách tên không tìm thấy

### 2.2 Sync từ Excel (Admin - global)

**Endpoint:** `POST /api/admin/sync-excel`

**Role:** Admin (system-level)

**Body:**
```json
{
  "excelUrl": "https://sharepoint.com/...",
  "namesToSync": ["Hoàng Bách", "Nguyễn Văn A"]
}
```

**Response:**
```json
{
  "success": true,
  "processed": 10,
  "updated": 8,
  "notFound": 2,
  "notFoundNames": ["Trần Thị B", "Lê Văn C"]
}
```

**Logic:**
- Sync điểm cho tất cả user có trong Excel
- Nếu user có trong DB -> update điểm
- Nếu user KHÔNG có trong DB -> create mới với điểm từ Excel
- Nếu `namesToSync` được cung cấp -> chỉ sync những người đó

### 2.3 Get All Users (Admin)

**Endpoint:** `GET /api/admin/users`

**Response:**
```json
{
  "users": [
    {
      "externalId": "abc123...",
      "displayName": "Hoàng Bách",
      "score": 15.5,
      "avatarUrl": "data:image/...",
      "createdAt": "2024-10-10T10:00:00Z"
    }
  ]
}
```

### 2.4 Update User Score (Admin)

**Endpoint:** `PATCH /api/admin/users/:id`

**Body:**
```json
{
  "score": 18.5
}
```

## 3. Logic Mapping Tên

### 3.1 Priority Search
1. **Exact match** (case-insensitive): `displayName.toLowerCase() === excelName.toLowerCase()`
2. **Partial match**: Nếu không exact match, tìm closest match bằng fuzzy search
3. **Mapping table**: Nếu không match được, tra cứu bảng mapping (nếu có)

### 3.2 Mapping Table Schema
```typescript
{
  _id: ObjectId,
  excelName: string,      // Tên trong Excel
  dbUserId: string,       // externalId trong users collection
  displayName: string,    // Tên hiển thị trong hệ thống
  confidence: number,     // 0-100, độ tin cậy của mapping
  lastSyncedAt: Date,
  createdAt: Date,
  updatedAt: Date,
}
```

## 4. Cấu hình .env

```env
SHAREPOINT_EXCEL_URL=https://your-sharepoint.com/sites/teams/Shared%20Documents/players.xlsx

# Authentication (nếu dùng MS Graph API)
SHAREPOINT_AUTH_TYPE=client_credentials
SHAREPOINT_TENANT_ID=your-tenant-id
SHAREPOINT_CLIENT_ID=your-client-id
SHAREPOINT_CLIENT_SECRET=your-client-secret
```

## 5. Implementation Tasks

- [x] Install `xlsx` và `axios`
- [x] Tạo repository层 (UserRepository, RoomRepository)
- [x] Tạo service layer (AdminService, RoomService)
- [x] Tạo routes (adminRoutes, roomRoutes)
- [x] Implement `AdminService.syncPointsFromExcel()` với xlsx
- [x] Implement SharePoint authentication (MS Graph API)
- [x] Implement mapping table service
- [ ] Test với file Excel mẫu

## 6. Xử lý lỗi

| Error | Description | Recovery |
|-------|-------------|----------|
| Excel not found | File Excel không tồn tại hoặc URL sai | Return 400 |
| Auth failed | SharePoint authentication thất bại | Return 401 |
| Parse error | File Excel không hợp lệ | Return 400 |
| DB error | MongoDB operation thất bại | Return 500 |
| Name not found | Tên trong Excel không khớp với user nào | Return success nhưng list `notFoundNames` |

## 7. Security

- Admin route cần protected (authentication middleware)
- Token có thể lưu trong `.env` hoặc environment
- Log mỗi lần sync với audit trail
- Host chỉ được sync trong room của mình

## 8. Implementation Details

### Files Created
- `apps/server/src/utils/excelParser.ts` - Excel parsing utilities with fuzzy name matching
- `apps/server/src/utils/sharepointFetcher.ts` - SharePoint authentication and file fetching
- `apps/server/src/services/adminService.ts` - Admin service with Excel sync logic

### Files Modified
- `apps/server/src/services/adminService.ts` - Implemented `syncPointsFromExcel()`
- `apps/server/src/routes/adminRoutes.ts` - Added namesToSync parameter support
- `apps/server/src/routes/roomRoutes.ts` - Added room-level Excel sync endpoint

### SharePoint Authentication
Uses Microsoft Graph API with client credentials flow:
```
POST https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token
```

Required environment variables:
- `SHAREPOINT_TENANT_ID`
- `SHAREPOINT_CLIENT_ID`
- `SHAREPOINT_CLIENT_SECRET`

### Name Matching Logic
1. Exact match (case-insensitive) - 100% confidence
2. Fuzzy match using character-level similarity - 0-100% confidence
3. Minimum confidence threshold: 70%

### Usage Examples

**Admin Sync (All from Excel):**
```bash
curl -X POST http://localhost:4000/api/admin/sync-excel \
  -H "Content-Type: application/json" \
  -d '{"excelUrl": "https://sharepoint.com/.../players.xlsx"}'
```

**Admin Sync (Specific Players):**
```bash
curl -X POST http://localhost:4000/api/admin/sync-excel \
  -H "Content-Type: application/json" \
  -d '{
    "excelUrl": "https://sharepoint.com/.../players.xlsx",
    "namesToSync": ["Hoàng Bách", "Nguyễn Văn A"]
  }'
```

**Host Sync (Room-specific):**
```bash
curl -X POST http://localhost:4000/api/rooms/ABC123/sync-excel \
  -H "Content-Type: application/json" \
  -d '{
    "excelUrl": "https://sharepoint.com/.../players.xlsx",
    "playerNames": ["Hoàng Bách", "Nguyễn Văn A"]
  }'
```