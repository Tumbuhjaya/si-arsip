# Instructions to Run Database Migration

## Manual SQL Migration

Since the MySQL executable was not found in expected Laragon paths, please run the following SQL manually:

### Option 1: Using phpMyAdmin
1. Open phpMyAdmin (typically at http://localhost/phpmyadmin)
2. Select database `db_arsip`
3. Go to the SQL tab
4. Run the following SQL:

```sql
-- Add lokasi column (VARCHAR, nullable)
ALTER TABLE nama_personil
ADD COLUMN lokasi VARCHAR(255) NULL
AFTER alamat;

-- Add tanggal_lahir column (DATE, nullable)
ALTER TABLE nama_personil
ADD COLUMN tanggal_lahir DATE NULL
AFTER npwp;

-- Update existing records to set default values if needed
UPDATE nama_personil
SET lokasi = NULL
WHERE lokasi IS NULL;

UPDATE nama_personil
SET tanggal_lahir = NULL
WHERE tanggal_lahir IS NULL;
```

### Option 2: Using MySQL Command Line
If you have MySQL installed in your PATH, run:

```bash
mysql -u root db_arsip -e "ALTER TABLE nama_personil ADD COLUMN lokasi VARCHAR(255) NULL AFTER alamat; ALTER TABLE nama_personil ADD COLUMN tanggal_lahir DATE NULL AFTER npwp;"
```

### Option 3: Using Laragon Toolbar
1. Open Laragon
2. Click the MySQL icon
3. Open phpMyAdmin
4. Run the SQL above

## What Has Been Updated

### 1. Database Schema (after migration)
- Added `lokasi` column (VARCHAR 255, nullable)
- Added `tanggal_lahir` column (DATE, nullable)

### 2. Form Page (`views/pages/personil/form.ejs`)
- Added "Lokasi" input field between Alamat and KTP/NPWP section
- Added "Tanggal Lahir" date picker field

### 3. Route Handlers (`routes/personil.js`)
- Updated form submission (POST /tambah)
- Updated form editing (POST /edit/:id)
- Both now save/ update `lokasi` and `tanggal_lahir` fields

### 4. List Page (`views/pages/personil/index.ejs`)
- Added "Lokasi" column in table header
- Added "Tanggal Lahir" column in table header
- Updated table rows to display new columns
- Updated detail modal to show the new fields

## Testing

1. Navigate to http://localhost:3000/personil/tambah
2. Fill in the lokasi and tanggal_lahir fields
3. Save the record
4. Click the detail button to verify the fields are displayed
5. Edit the record to verify the fields are pre-filled
6. View the list to verify the columns are visible

All code changes are ready! Once you run the SQL migration, the new fields will be functional.