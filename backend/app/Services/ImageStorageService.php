<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Intervention\Image\ImageManager;
use Symfony\Component\HttpFoundation\File\File;

class ImageStorageService
{
    protected const MAX_IMAGES_PER_AD = 10;
    protected const MAX_FILE_SIZE = 10 * 1024 * 1024;

    protected const ALLOWED_MIMES = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
    ];

    protected const ORIGINAL_MAX_WIDTH = 1920;
    protected const MEDIUM_MAX_WIDTH = 800;
    protected const THUMBNAIL_WIDTH = 400;
    protected const THUMBNAIL_HEIGHT = 300;

    protected ImageManager $manager;

    public function __construct()
    {
        $this->manager = ImageManager::gd();
    }

    public function upload(UploadedFile|File $file, array $options = []): array
    {
        $folder = $options['folder'] ?? 'ads';
        $adId = $options['ad_id'] ?? null;
        $userId = $options['user_id'] ?? null;

        $basePath = $this->resolveBasePath($folder, $adId, $userId);
        $baseName = (string) Str::uuid();
        $extension = 'jpg';

        $originalRel = $basePath . '/original/' . $baseName . '.' . $extension;
        $mediumRel = $basePath . '/medium/' . $baseName . '.' . $extension;
        $thumbnailRel = $basePath . '/thumbnail/' . $baseName . '.' . $extension;

        $disk = Storage::disk('public');

        $image = $this->manager->read($file->getPathname());
        $width = $image->width();
        $height = $image->height();

        // Original (scaled down only)
        $original = $this->manager->read($file->getPathname());
        $original->scaleDown(self::ORIGINAL_MAX_WIDTH);
        $disk->put($originalRel, (string) $original->toJpeg(85));

        // Medium
        $medium = $this->manager->read($file->getPathname());
        $medium->scaleDown(self::MEDIUM_MAX_WIDTH);
        $disk->put($mediumRel, (string) $medium->toJpeg(80));

        // Thumbnail (cover)
        $thumb = $this->manager->read($file->getPathname());
        $thumb->cover(self::THUMBNAIL_WIDTH, self::THUMBNAIL_HEIGHT);
        $disk->put($thumbnailRel, (string) $thumb->toJpeg(75));

        $publicId = $basePath . '/' . $baseName;

        return [
            'public_id' => $publicId,
            'url' => '/storage/' . $originalRel,
            'original_url' => '/storage/' . $originalRel,
            'thumbnail_url' => '/storage/' . $thumbnailRel,
            'medium_url' => '/storage/' . $mediumRel,
            'width' => $width,
            'height' => $height,
            'file_size' => $file->getSize(),
        ];
    }

    public function delete(string $publicId): void
    {
        if (empty($publicId)) {
            Log::warning('ImageStorage: delete skipped — empty public_id');
            return;
        }

        // Only handle local public_id paths (contain a slash and no http)
        if (str_starts_with($publicId, 'http://') || str_starts_with($publicId, 'https://')) {
            return;
        }

        $publicDisk = Storage::disk('public');
        $privateDisk = Storage::disk('local');

        $toDeletePublic = [];
        $toDeletePrivate = [];
        $base = $publicId;
        $parts = explode('/', $base);
        $baseName = array_pop($parts);
        $dir = implode('/', $parts);
        $originalRel = $dir . '/original/' . $baseName . '.jpg';
        $mediumRel = $dir . '/medium/' . $baseName . '.jpg';
        $thumbnailRel = $dir . '/thumbnail/' . $baseName . '.jpg';
        $flatRel = $publicId . '.jpg';
        if ($publicDisk->exists($flatRel)) {
            $toDeletePublic[] = $flatRel;
        }
        if ($privateDisk->exists($flatRel)) {
            $toDeletePrivate[] = $flatRel;
        }
        foreach ([$originalRel, $mediumRel, $thumbnailRel] as $rel) {
            if ($publicDisk->exists($rel)) {
                $toDeletePublic[] = $rel;
            }
            if ($privateDisk->exists($rel)) {
                $toDeletePrivate[] = $rel;
            }
        }

        if (empty($toDeletePublic) && empty($toDeletePrivate)) {
            // Not a local file (likely Cloudinary public_id) — skip silently
            return;
        }

        if (!empty($toDeletePublic)) {
            $publicDisk->delete($toDeletePublic);
        }
        if (!empty($toDeletePrivate)) {
            $privateDisk->delete($toDeletePrivate);
        }
    }

    public function deleteMany(array $publicIds): void
    {
        foreach ($publicIds as $publicId) {
            $this->delete($publicId);
        }
    }

    public function url(string $publicId): string
    {
        if (empty($publicId)) {
            return '';
        }
        if (str_starts_with($publicId, 'http://') || str_starts_with($publicId, 'https://') || str_starts_with($publicId, '/storage/')) {
            return $publicId;
        }
        return '/storage/' . $publicId . '.jpg';
    }

    public function thumbnailUrl(string $publicId, int $width = 300, int $height = 300): string
    {
        if (empty($publicId) || str_starts_with($publicId, 'http://') || str_starts_with($publicId, 'https://')) {
            return $publicId;
        }
        $parts = explode('/', $publicId);
        $baseName = array_pop($parts);
        $dir = implode('/', $parts);
        return '/storage/' . $dir . '/thumbnail/' . $baseName . '.jpg';
    }

    public function mediumUrl(string $publicId, int $width = 800, int $height = 600): string
    {
        if (empty($publicId) || str_starts_with($publicId, 'http://') || str_starts_with($publicId, 'https://')) {
            return $publicId;
        }
        $parts = explode('/', $publicId);
        $baseName = array_pop($parts);
        $dir = implode('/', $parts);
        return '/storage/' . $dir . '/medium/' . $baseName . '.jpg';
    }

    public function placeholderUrl(string $type = 'default'): string
    {
        return '/placeholder-image.svg';
    }

    public function validateImage(UploadedFile $file): array
    {
        if (!in_array($file->getMimeType(), self::ALLOWED_MIMES)) {
            throw new \InvalidArgumentException(
                'Invalid image type. Allowed: ' . implode(', ', self::ALLOWED_MIMES)
            );
        }

        if ($file->getSize() > self::MAX_FILE_SIZE) {
            throw new \InvalidArgumentException(
                'Image too large. Maximum: ' . (self::MAX_FILE_SIZE / 1024 / 1024) . 'MB'
            );
        }

        $imageInfo = @getimagesize($file->getPathname());

        return [
            'width' => $imageInfo[0] ?? 0,
            'height' => $imageInfo[1] ?? 0,
            'size' => $file->getSize(),
        ];
    }

    public static function getMaxImagesPerAd(): int
    {
        return self::MAX_IMAGES_PER_AD;
    }

    public static function getAllowedFormats(): array
    {
        return ['jpg', 'jpeg', 'png', 'webp', 'gif'];
    }

    public static function getMaxFileSize(): int
    {
        return self::MAX_FILE_SIZE;
    }

    public function uploadAvatar(UploadedFile|File $file, int $userId): array
    {
        return $this->uploadSingle($file, 'avatars/' . $userId, 512);
    }

    public function uploadBanner(UploadedFile|File $file): array
    {
        return $this->uploadSingle($file, 'banners', 1920);
    }

    public function uploadWatermarkLogo(UploadedFile|File $file): array
    {
        return $this->uploadSingle($file, 'watermarks', 512);
    }

    public function uploadProof(UploadedFile|File $file, int $userId): array
    {
        $disk = Storage::disk('local');
        $dir = 'proofs/' . $userId;
        $baseName = (string) Str::uuid();
        $relative = $dir . '/' . $baseName . '.jpg';

        $image = $this->manager->read($file->getPathname());
        $width = $image->width();
        $height = $image->height();

        $img = $this->manager->read($file->getPathname());
        $img->scaleDown(1920);
        $disk->put($relative, (string) $img->toJpeg(85));

        return [
            'public_id' => $relative,
            'relative' => $relative,
            'width' => $width,
            'height' => $height,
            'file_size' => $file->getSize(),
        ];
    }

    protected function uploadSingle(UploadedFile|File $file, string $dir, int $maxWidth): array
    {
        $disk = Storage::disk('public');
        $baseName = (string) Str::uuid();
        $relative = trim($dir, '/') . '/' . $baseName . '.jpg';

        $image = $this->manager->read($file->getPathname());
        $width = $image->width();
        $height = $image->height();

        $img = $this->manager->read($file->getPathname());
        $img->scaleDown($maxWidth);
        $disk->put($relative, (string) $img->toJpeg(85));

        $url = '/storage/' . $relative;
        $absolute = rtrim(config('app.url'), '/') . $url;

        return [
            'public_id' => trim($dir, '/') . '/' . $baseName,
            'url' => $absolute,
            'relative' => $relative,
            'width' => $width,
            'height' => $height,
            'file_size' => $file->getSize(),
        ];
    }
    protected function resolveBasePath(string $folder, ?int $adId, ?int $userId): string
    {
        $folder = trim($folder, '/');
        if ($folder === 'ads') {
            $segment = $adId ? (string) $adId : 'general';
            return 'ads/' . $segment;
        }
        if ($userId) {
            return $folder . '/' . $userId;
        }
        return $folder . '/general';
    }
}
