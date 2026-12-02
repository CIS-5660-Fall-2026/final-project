#ifndef CIS5660_BLOCK_ATLAS_MIP_INCLUDED
#define CIS5660_BLOCK_ATLAS_MIP_INCLUDED

float GetBlockAtlasMip(float2 continuousUv, float2 textureSize)
{
    float2 footprintX = ddx(continuousUv) * textureSize;
    float2 footprintY = ddy(continuousUv) * textureSize;
    float footprintSquared = max(dot(footprintX, footprintX), dot(footprintY, footprintY));

    float2 tileSize = textureSize / float2(5.0, 4.0);
    float lastTileMip = floor(log2(max(1.0, min(tileSize.x, tileSize.y))));
    return clamp(0.5 * log2(max(1.0, footprintSquared)), 0.0, lastTileMip);
}

half4 SampleBlockAtlas(float2 uv, float2 textureSize, TEXTURE2D_PARAM(atlas, samplerAtlas))
{
    return SAMPLE_TEXTURE2D_LOD(atlas, samplerAtlas, uv, GetBlockAtlasMip(uv, textureSize));
}

#endif
