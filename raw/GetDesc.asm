18045b5a0  push rsi
18045b5a2  sub rsp,0x50h
18045b5a6  cmp byte [rel 0x183F982EBh],0
18045b5ad  mov rsi,rcx
18045b5b0  jne short 0x000000018045B5F5h
18045b5b2  lea rcx,[rel 0x183D1B860h]
18045b5b9  call 0x0000000180383950h
18045b5be  lea rcx,[rel 0x183D42170h]
18045b5c5  call 0x0000000180383950h
18045b5ca  lea rcx,[rel 0x183D42268h]
18045b5d1  call 0x0000000180383950h
18045b5d6  lea rcx,[rel 0x183D37E70h]
18045b5dd  call 0x0000000180383950h
18045b5e2  lea rcx,[rel 0x183D58740h]
18045b5e9  call 0x0000000180383950h
18045b5ee  mov byte [rel 0x183F982EBh],1
18045b5f5  cmp qword [rsi+0x28h],0
18045b5fa  je near 0x000000018045BAF8h
18045b600  mov [rsp+0x68h],rbx
18045b605  mov [rsp+0x48h],rbp
18045b60a  mov [rsp+0x40h],rdi
18045b60f  mov [rsp+0x38h],r14
18045b614  mov [rsp+0x30h],r15
18045b619  mov rax,[rsi+0x28h]
18045b61d  mov rbx,[rel 0x183D58740h]
18045b624  mov rbp,rbx
18045b627  mov ecx,[rax+0x48h]
18045b62a  cmp ecx,1
18045b62d  jne near 0x000000018045B6B3h
18045b633  xor edx,edx
18045b635  mov ecx,0x12h
18045b63a  call 0x00000001805762D0h
18045b63f  test rax,rax
18045b642  je near 0x000000018045BB1Dh
18045b648  xor edx,edx
18045b64a  mov rcx,rax
18045b64d  call 0x000000018056A9E0h
18045b652  xor edx,edx
18045b654  mov ecx,0x13h
18045b659  mov rbp,rax
18045b65c  call 0x00000001805762D0h
18045b661  test rax,rax
18045b664  je near 0x000000018045BB1Dh
18045b66a  xor edx,edx
18045b66c  mov rcx,rax
18045b66f  call 0x000000018056A9E0h
18045b674  mov rcx,[rsi+0x28h]
18045b678  test rcx,rcx
18045b67b  je near 0x000000018045BB1Dh
18045b681  movzx edx,byte [rcx+0x4Ch]
18045b685  mov rcx,[rsi+0x20h]
18045b689  test rcx,rcx
18045b68c  je near 0x000000018045BB1Dh
18045b692  test dl,dl
18045b694  je short 0x000000018045B6A3h
18045b696  cmp dword [rcx+0x1Ch],0
18045b69a  cmovg rbp,rax
18045b69e  jmp 0x000000018045B73Bh
18045b6a3  cmp dword [rcx+0x1Ch],0
18045b6a7  cmovg rax,rbp
18045b6ab  mov rbp,rax
18045b6ae  jmp 0x000000018045B73Bh
18045b6b3  cmp ecx,2
18045b6b6  jne short 0x000000018045B725h
18045b6b8  xor edx,edx
18045b6ba  mov ecx,0xA0h
18045b6bf  call 0x00000001805762D0h
18045b6c4  test rax,rax
18045b6c7  je near 0x000000018045BB1Dh
18045b6cd  xor edx,edx
18045b6cf  mov rcx,rax
18045b6d2  call 0x000000018056A9E0h
18045b6d7  xor edx,edx
18045b6d9  mov ecx,0xA1h
18045b6de  mov rbp,rax
18045b6e1  call 0x00000001805762D0h
18045b6e6  test rax,rax
18045b6e9  je near 0x000000018045BB1Dh
18045b6ef  xor edx,edx
18045b6f1  mov rcx,rax
18045b6f4  call 0x000000018056A9E0h
18045b6f9  mov rcx,[rsi+0x28h]
18045b6fd  test rcx,rcx
18045b700  je near 0x000000018045BB1Dh
18045b706  movzx edx,byte [rcx+0x4Ch]
18045b70a  mov rcx,[rsi+0x20h]
18045b70e  test rcx,rcx
18045b711  je near 0x000000018045BB1Dh
18045b717  test dl,dl
18045b719  je short 0x000000018045B6A3h
18045b71b  cmp dword [rcx+0x1Ch],0
18045b71f  cmovg rbp,rax
18045b723  jmp short 0x000000018045B73Bh
18045b725  mov rcx,rax
18045b728  test rax,rax
18045b72b  je near 0x000000018045BB1Dh
18045b731  xor edx,edx
18045b733  call 0x000000018056E720h
18045b738  mov rbx,rax
18045b73b  mov r8d,[rsi+0x5Ch]
18045b73f  lea edx,[r8-1]
18045b743  test edx,edx
18045b745  je near 0x000000018045BA29h
18045b74b  sub edx,1
18045b74e  je near 0x000000018045B8ACh
18045b754  sub edx,1
18045b757  je near 0x000000018045B88Ch
18045b75d  cmp edx,1
18045b760  je near 0x000000018045B83Dh
18045b766  cmp r8d,0x64h
18045b76a  jne near 0x000000018045BAD6h
18045b770  cmp qword [rsi+0x48h],0
18045b775  je near 0x000000018045B824h
18045b77b  cmp qword [rsi+0x50h],0
18045b780  je near 0x000000018045B824h
18045b786  mov rcx,[rsi+0x48h]
18045b78a  test rcx,rcx
18045b78d  je near 0x000000018045BB1Dh
18045b793  mov ecx,[rcx+0x38h]
18045b796  xor edx,edx
18045b798  call 0x0000000180575B50h
18045b79d  mov rcx,[rsi+0x28h]
18045b7a1  mov rbx,rax
18045b7a4  test rax,rax
18045b7a7  je short 0x000000018045B828h
18045b7a9  test rcx,rcx
18045b7ac  je near 0x000000018045BB05h
18045b7b2  xor edx,edx
18045b7b4  call 0x000000018056E720h
18045b7b9  mov rcx,[rsi+0x50h]
18045b7bd  mov rdi,rax
18045b7c0  test rcx,rcx
18045b7c3  je near 0x000000018045BB05h
18045b7c9  xor edx,edx
18045b7cb  call 0x000000018056A9E0h
18045b7d0  xor edx,edx
18045b7d2  mov rcx,rbx
18045b7d5  mov rbp,rax
18045b7d8  call 0x000000018056A9E0h
18045b7dd  mov rcx,[rsi+0x20h]
18045b7e1  mov rbx,rax
18045b7e4  test rcx,rcx
18045b7e7  je near 0x000000018045BB05h
18045b7ed  mov ecx,[rcx+0x28h]
18045b7f0  lea rdx,[rsp+0x70h]
18045b7f5  mov [rsp+0x70h],ecx
18045b7f9  mov rcx,[rel 0x183D1B860h]
18045b800  call 0x0000000180358C90h
18045b805  mov r9,rax
18045b808  mov qword [rsp+0x20h],0
18045b811  mov r8,rbx
18045b814  mov rdx,rbp
18045b817  mov rcx,rdi
18045b81a  call 0x00000001821D90B0h
18045b81f  jmp 0x000000018045BAD3h
18045b824  mov rcx,[rsi+0x28h]
18045b828  test rcx,rcx
18045b82b  je near 0x000000018045BB1Dh
18045b831  xor edx,edx
18045b833  call 0x000000018056E720h
18045b838  jmp 0x000000018045BAD3h
18045b83d  mov rcx,[rsi+0x28h]
18045b841  test rcx,rcx
18045b844  je near 0x000000018045BB0Bh
18045b84a  xor edx,edx
18045b84c  call 0x000000018056E720h
18045b851  mov rcx,[rsi+0x20h]
18045b855  mov rbx,rax
18045b858  test rcx,rcx
18045b85b  je near 0x000000018045BB0Bh
18045b861  mov ecx,[rcx+0x1Ch]
18045b864  lea rdx,[rsp+0x70h]
18045b869  mov [rsp+0x70h],ecx
18045b86d  mov rcx,[rel 0x183D1B860h]
18045b874  call 0x0000000180358C90h
18045b879  xor r8d,r8d
18045b87c  mov rdx,rax
18045b87f  mov rcx,rbx
18045b882  call 0x00000001821D91F0h
18045b887  jmp 0x000000018045BAD3h
18045b88c  cmp qword [rsi+0x38h],0
18045b891  je short 0x000000018045B824h
18045b893  mov rcx,[rsi+0x38h]
18045b897  test rcx,rcx
18045b89a  je near 0x000000018045BB1Dh
18045b8a0  xor edx,edx
18045b8a2  call 0x000000018056A940h
18045b8a7  jmp 0x000000018045BAD3h
18045b8ac  cmp qword [rsi+0x30h],0
18045b8b1  je near 0x000000018045B824h
18045b8b7  mov rax,[rsi+0x28h]
18045b8bb  test rax,rax
18045b8be  je near 0x000000018045BB1Dh
18045b8c4  cmp qword [rax+0x40h],0
18045b8c9  je near 0x000000018045B824h
18045b8cf  mov rcx,[rax+0x40h]
18045b8d3  cmp dword [rcx+0x18h],0
18045b8d7  jbe near 0x000000018045BB17h
18045b8dd  cmp dword [rcx+0x18h],1
18045b8e1  jbe near 0x000000018045BB17h
18045b8e7  test rax,rax
18045b8ea  je near 0x000000018045BB11h
18045b8f0  cmp dword [rcx+0x18h],2
18045b8f4  jbe near 0x000000018045BB17h
18045b8fa  mov r8,[rsi+0x20h]
18045b8fe  test r8,r8
18045b901  je near 0x000000018045BB11h
18045b907  movd xmm0,[r8+0x18h]
18045b90d  xor edx,edx
18045b90f  movd xmm1,[r8+0x18h]
18045b915  movd xmm2,[r8+0x18h]
18045b91b  cvtdq2ps xmm0,xmm0
18045b91e  cvtdq2ps xmm1,xmm1
18045b921  mulss xmm0,[rcx+0x20h]
18045b926  cvtdq2ps xmm2,xmm2
18045b929  mulss xmm0,xmm1
18045b92d  mulss xmm2,[rcx+0x24h]
18045b932  addss xmm0,xmm2
18045b936  addss xmm0,[rcx+0x28h]
18045b93b  call 0x0000000180443440h
18045b940  mov ebx,eax
18045b942  mov rax,[rsi+0x30h]
18045b946  test rax,rax
18045b949  je near 0x000000018045BB11h
18045b94f  movd xmm0,ebx
18045b953  xor edx,edx
18045b955  cvtdq2ps xmm0,xmm0
18045b958  mulss xmm0,[rax+0x20h]
18045b95d  call 0x0000000180443440h
18045b962  mov rcx,[rsi+0x30h]
18045b966  mov r14d,eax
18045b969  test rcx,rcx
18045b96c  je near 0x000000018045BB11h
18045b972  movd xmm0,ebx
18045b976  xor edx,edx
18045b978  cvtdq2ps xmm0,xmm0
18045b97b  mulss xmm0,[rcx+0x24h]
18045b980  call 0x0000000180443440h
18045b985  xor edx,edx
18045b987  mov ecx,0x19h
18045b98c  mov r15d,eax
18045b98f  call 0x00000001805762D0h
18045b994  test rax,rax
18045b997  je near 0x000000018045BB11h
18045b99d  xor edx,edx
18045b99f  mov rcx,rax
18045b9a2  call 0x000000018056A9E0h
18045b9a7  xor edx,edx
18045b9a9  mov ecx,r14d
18045b9ac  mov rdi,rax
18045b9af  call 0x0000000180458D40h
18045b9b4  mov rcx,[rel 0x183D1B860h]
18045b9bb  lea rdx,[rsp+0x70h]
18045b9c0  mov [rsp+0x70h],eax
18045b9c4  call 0x0000000180358C90h
18045b9c9  xor edx,edx
18045b9cb  mov ecx,r15d
18045b9ce  mov rbx,rax
18045b9d1  call 0x0000000180458D40h
18045b9d6  mov rcx,[rel 0x183D1B860h]
18045b9dd  lea rdx,[rsp+0x78h]
18045b9e2  mov [rsp+0x78h],eax
18045b9e6  call 0x0000000180358C90h
18045b9eb  xor r9d,r9d
18045b9ee  mov r8,rax
18045b9f1  mov rdx,rbx
18045b9f4  mov rcx,rdi
18045b9f7  call 0x00000001821D94A0h
18045b9fc  mov rcx,[rsi+0x28h]
18045ba00  mov rbx,rax
18045ba03  test rcx,rcx
18045ba06  je near 0x000000018045BB11h
18045ba0c  xor edx,edx
18045ba0e  call 0x000000018056E720h
18045ba13  xor r9d,r9d
18045ba16  mov r8,rbx
18045ba19  mov rdx,rbp
18045ba1c  mov rcx,rax
18045ba1f  call 0x00000001821D94A0h
18045ba24  jmp 0x000000018045BAD3h
18045ba29  mov rax,[rsi+0x28h]
18045ba2d  test rax,rax
18045ba30  je near 0x000000018045BB1Dh
18045ba36  mov rcx,[rsi+0x20h]
18045ba3a  test rcx,rcx
18045ba3d  je near 0x000000018045BB1Dh
18045ba43  mov ecx,[rcx+0x1Ch]
18045ba46  xor edx,edx
18045ba48  cmp dword [rax+0x48h],1
18045ba4c  je short 0x000000018045BA6Fh
18045ba4e  call 0x0000000180458D40h
18045ba53  xor edx,edx
18045ba55  mov [rsp+0x60h],eax
18045ba59  lea rcx,[rsp+0x60h]
18045ba5e  call 0x000000018238D400h
18045ba63  mov rdx,[rel 0x183D42268h]
18045ba6a  mov rcx,rbp
18045ba6d  jmp short 0x000000018045BA8Eh
18045ba6f  call 0x0000000180458D40h
18045ba74  xor edx,edx
18045ba76  mov [rsp+0x60h],eax
18045ba7a  lea rcx,[rsp+0x60h]
18045ba7f  call 0x000000018238D400h
18045ba84  mov rcx,[rel 0x183D42170h]
18045ba8b  mov rdx,rbp
18045ba8e  xor r9d,r9d
18045ba91  mov r8,rax
18045ba94  call 0x00000001821D5FA0h
18045ba99  mov rcx,[rsi+0x28h]
18045ba9d  mov rbx,rax
18045baa0  test rcx,rcx
18045baa3  je short 0x000000018045BB1Dh
18045baa5  xor edx,edx
18045baa7  call 0x000000018056E720h
18045baac  mov rdx,[rel 0x183D58740h]
18045bab3  xor r9d,r9d
18045bab6  mov r8,rbx
18045bab9  mov rcx,rax
18045babc  call 0x00000001821D94A0h
18045bac1  mov rdx,[rel 0x183D37E70h]
18045bac8  xor r8d,r8d
18045bacb  mov rcx,rax
18045bace  call 0x00000001821D62C0h
18045bad3  mov rbx,rax
18045bad6  mov r14,[rsp+0x38h]
18045badb  mov rax,rbx
18045bade  mov rbx,[rsp+0x68h]
18045bae3  mov rdi,[rsp+0x40h]
18045bae8  mov r15,[rsp+0x30h]
18045baed  mov rbp,[rsp+0x48h]
18045baf2  add rsp,0x50h
18045baf6  pop rsi
18045baf7  ret