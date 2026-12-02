Shader "Dungeon/ContinuousFloor"
{
    Properties { _MainTex("Stone",2D)="white"{} _Play("Play view",Float)=0 _Grid("Tile grid",Float)=1 _Color("Tint",Color)=(1,1,1,1) }
    SubShader { Tags {"RenderType"="Opaque"} Cull Off ZWrite On
        Pass { CGPROGRAM
        #pragma vertex vert
        #pragma fragment frag
        #include "UnityCG.cginc"
        struct appdata {float4 vertex:POSITION;float2 uv:TEXCOORD0;};
        struct v2f {float4 pos:SV_POSITION;float2 tile:TEXCOORD0;};
        sampler2D _MainTex;float _Play,_Grid;fixed4 _Color;
        v2f vert(appdata v){v2f o;o.pos=UnityObjectToClipPos(v.vertex);o.tile=v.uv;return o;}
        fixed4 frag(v2f i):SV_Target{
            if(_Play>.5)return tex2D(_MainTex,i.tile/4)*_Color;
            float2 d=min(frac(i.tile),1-frac(i.tile));float2 aa=max(fwidth(i.tile)*.75,.008);
            float2 gridMask=1-smoothstep(aa,aa*2,d);float dashX=step(.44,frac(i.tile.y*5));float dashY=step(.44,frac(i.tile.x*5));float grid=max(gridMask.x*dashX,gridMask.y*dashY)*_Grid;
            return lerp(fixed4(.96,.96,.92,1),fixed4(.65,.70,.67,1),grid*.5)*_Color;
        }
        ENDCG }
    }
}
