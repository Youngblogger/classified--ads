<?php

namespace Tests\Feature;

use App\Services\ImageStorageService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\File;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Verifies the image pipeline contract that the masonry card depends on:
 *  - the uploaded ORIGINAL dimensions are reported (width/height);
 *  - the MEDIUM derivative preserves the original aspect ratio (not 4:3);
 *  - the THUMBNAIL is the 400x300 (4:3) cover-cropped derivative.
 * This proves that using medium_url for cards preserves aspect ratio, while
 * thumbnail_url is the cropped variant (and why the card must not use it).
 */
class ImageStorageAspectTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
    }

    private function makeImage(int $w, int $h, string $path): void
    {
        $im = imagecreatetruecolor($w, $h);
        $bg = imagecolorallocate($im, 200, 30, 30);
        imagefilledrectangle($im, 0, 0, $w, $h, $bg);
        imagejpeg($im, $path, 90);
        imagedestroy($im);
    }

    private function relFromUrl(string $url): string
    {
        return ltrim(substr($url, strlen('/storage/')), '/');
    }

    public function test_medium_preserves_aspect_ratio_while_thumbnail_is_4_3_and_dims_are_original(): void
    {
        $storage = new ImageStorageService();

        $cases = [
            [1080, 1920], // 9:16 portrait
            [900, 1200],  // 3:4 portrait
            [800, 800],   // 1:1 square
            [1600, 900],  // 16:9 landscape
            [600, 2400],  // exceptionally tall portrait
        ];

        foreach ($cases as [$w, $h]) {
            $tmp = tempnam(sys_get_temp_dir(), 'ilist_img') . '.jpg';
            $this->makeImage($w, $h, $tmp);

            try {
                $result = $storage->upload(new File($tmp), ['folder' => 'ads']);

                // Original dimensions are reported and equal the source.
                $this->assertSame($w, $result['width'], "width for {$w}x{$h}");
                $this->assertSame($h, $result['height'], "height for {$w}x{$h}");

                // medium and thumbnail are distinct files.
                $this->assertNotSame($result['medium_url'], $result['thumbnail_url']);

                // Thumbnail is the 400x300 (4:3) cover-cropped derivative.
                $thumbRel = $this->relFromUrl($result['thumbnail_url']);
                $thumbSize = getimagesize(Storage::disk('public')->path($thumbRel));
                $this->assertSame(400, $thumbSize[0]);
                $this->assertSame(300, $thumbSize[1]);

                // Medium preserves the original aspect ratio (NOT 4:3).
                $medRel = $this->relFromUrl($result['medium_url']);
                $medSize = getimagesize(Storage::disk('public')->path($medRel));
                $this->assertEqualsWithDelta($w / $h, $medSize[0] / $medSize[1], 0.01, "Medium AR should match original {$w}x{$h}");
                $this->assertNotEquals(4 / 3, round($medSize[0] / $medSize[1], 4), 'Medium should not be 4:3 cropped');
            } finally {
                @unlink(Storage::disk('public')->path($this->relFromUrl($result['original_url'])));
                @unlink(Storage::disk('public')->path($this->relFromUrl($result['medium_url'])));
                @unlink(Storage::disk('public')->path($this->relFromUrl($result['thumbnail_url'])));
                @unlink($tmp);
            }
        }
    }
}
